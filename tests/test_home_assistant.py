"""Local MCP fixtures, encrypted settings, and model tool-loop regression tests."""
from copy import deepcopy
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
import tempfile
import threading
import unittest
from unittest.mock import Mock, patch
from urllib.request import Request, urlopen
from urllib.error import HTTPError

from chatgpt import ChatGPT, ConnectionError, RequestCancelled
from home_assistant import AssistClient, ConnectionSettings, endpoint


TOOL = {'name': 'HassTurnOn', 'description': 'Turn on an exposed light.',
        'inputSchema': {'type': 'object', 'properties': {'name': {'type': 'string'}},
                        'required': ['name'], 'additionalProperties': False}}
CALL = {'type': 'function_call', 'namespace': 'home_assistant', 'name': 'HassTurnOn',
        'call_id': 'home_call', 'arguments': '{"name":"Kitchen"}'}


class McpFixture(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        self.server.received.append((dict(self.headers), body))
        method = body['method']
        if self.server.fail:
            self.send_response(401)
            self.send_header('Content-Length', '0')
            self.end_headers()
            return
        if method == 'notifications/initialized':
            self.send_response(202)
            self.send_header('Content-Length', '0')
            self.end_headers()
            return
        result = {'initialize': {'protocolVersion': '2025-06-18', 'capabilities': {},
                                  'serverInfo': {'name': 'fixture', 'version': '1'}},
                  'tools/list': {'tools': [TOOL]},
                  'tools/call': {'content': [{'type': 'text', 'text': 'success'}]}}[method]
        data = json.dumps({'jsonrpc': '2.0', 'id': body['id'], 'result': result}).encode()
        if self.server.sse:
            data = b'event: message\ndata: ' + data + b'\n\n'
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream' if self.server.sse else 'application/json')
        self.send_header('Mcp-Session-Id', 'fixture-session')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)


class TransportTests(unittest.TestCase):
    def setUp(self):
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), McpFixture)
        self.server.received = []
        self.server.sse = False
        self.server.fail = False
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.client = AssistClient({'url': f'http://127.0.0.1:{self.server.server_port}', 'token': 'synthetic-secret'})

    def test_json_and_sse_handshake_catalog_and_action(self):
        for sse in (False, True):
            with self.subTest(sse=sse):
                self.server.sse = sse
                self.client.tools.clear()
                tools = self.client.discover()
                self.assertEqual(tools[0]['name'], 'home_assistant')
                self.assertEqual(len(tools[0]['tools']), 1)
                self.assertIn('success', self.client.execute(CALL))
                headers, body = self.server.received[-1]
                self.assertEqual(body['method'], 'tools/call')
                self.assertEqual(body['params']['arguments'], {'name': 'Kitchen'})
                self.assertEqual(headers['Authorization'], 'Bearer synthetic-secret')
                self.assertEqual(headers['Mcp-Session-Id'], 'fixture-session')

    def test_configured_timeout_reaches_transport(self):
        self.client.timeout = 37
        with patch.object(self.client.opener, 'open', wraps=self.client.opener.open) as transport:
            self.client.discover()
        self.assertTrue(transport.call_args_list)
        self.assertTrue(all(call.kwargs['timeout'] == 37 for call in transport.call_args_list))

    def test_invalid_arguments_and_unknown_tools_never_reach_server(self):
        self.client.discover()
        count = len(self.server.received)
        for call in [{**CALL, 'name': 'DeleteAll'}, {**CALL, 'namespace': 'other'},
                     {**CALL, 'arguments': '{}'}, {**CALL, 'arguments': '{"name":9}'},
                     {**CALL, 'arguments': '{"name":"Kitchen","extra":true}'}]:
            with self.subTest(call=call), self.assertRaises(ConnectionError):
                self.client.execute(call)
        self.assertEqual(len(self.server.received), count)

    def test_failed_action_is_not_retried_and_does_not_expose_token(self):
        self.client.discover()
        self.server.fail = True
        before = len(self.server.received)
        with self.assertRaises(ConnectionError) as error:
            self.client.execute(CALL)
        self.assertNotIn('synthetic-secret', str(error.exception))
        self.assertEqual(len(self.server.received), before + 1)

    def test_cancellation_prevents_action(self):
        self.client.discover()
        self.client.cancel_event = threading.Event()
        self.client.cancel_event.set()
        before = len(self.server.received)
        with self.assertRaises(RequestCancelled):
            self.client.execute(CALL)
        self.assertEqual(len(self.server.received), before)

    def test_read_only_lookup_error_is_returned_to_model_without_secret(self):
        self.client.tools = {'GetLiveContext': {**TOOL, 'annotations': {'readOnlyHint': True}}}
        error = {'isError': True, 'content': [{'type': 'text', 'text': 'No matching entity. synthetic-secret'}]}
        call = {**CALL, 'name': 'GetLiveContext'}
        with patch.object(self.client, 'rpc', return_value=error) as rpc:
            result = json.loads(self.client.execute(call))
        self.assertTrue(result['isError'])
        self.assertNotIn('synthetic-secret', json.dumps(result))
        self.assertIn('No matching entity.', result['content'][0]['text'])
        rpc.assert_called_once()

    def test_device_changing_tool_error_still_stops_without_retry(self):
        self.client.tools = {'HassTurnOn': TOOL}
        with patch.object(self.client, 'rpc', return_value={'isError': True}) as rpc:
            with self.assertRaises(ConnectionError):
                self.client.execute(CALL)
        rpc.assert_called_once()

    def test_endpoint_rejects_credentials_and_non_assist_paths(self):
        self.assertEqual(endpoint('http://homeassistant.lan'), 'http://homeassistant.lan/api/mcp/assist')
        for value in ['file:///etc/passwd', 'http://user:token@host', 'http://host/api/mcp/admin',
                      'http://host/?token=secret', 'http://host/#fragment', 'http://host/\n']:
            with self.subTest(value=value), self.assertRaises(ValueError):
                endpoint(value)


class ProtectedSettingsTests(unittest.TestCase):
    def test_token_is_encrypted_not_returned_and_replacement_requires_new_token(self):
        with tempfile.TemporaryDirectory() as directory:
            settings = ConnectionSettings(directory)
            status = settings.save({'url': 'http://homeassistant.lan', 'token': 'synthetic-ha-token', 'enabled': True})
            self.assertNotIn('token', status)
            self.assertTrue(status['has_token'])
            self.assertNotIn(b'synthetic-ha-token', settings.path.read_bytes())
            self.assertEqual(settings.snapshot()['token'], 'synthetic-ha-token')
            settings.save({'url': status['url'], 'token': '', 'enabled': False})
            self.assertFalse(settings.public_status()['enabled'])
            with self.assertRaises(ValueError):
                settings.save({'url': 'http://another-host', 'token': '', 'enabled': True})
            self.assertEqual(settings.snapshot()['url'], status['url'])
            self.assertFalse(settings.delete()['has_token'])


def stream(output, text=''):
    events = []
    if text:
        events.append({'type': 'response.output_text.delta', 'delta': text})
    events.append({'type': 'response.completed', 'response': {'output': output}})
    return io.BytesIO(''.join('data: ' + json.dumps(event) + '\n\n' for event in events).encode())


class ModelLoopTests(unittest.TestCase):
    def setUp(self):
        self.auth = ChatGPT.__new__(ChatGPT)
        self.auth.catalog = [{'id': 'test-model'}]
        self.auth.token = Mock(return_value='synthetic-openai-token')
        self.home = Mock()
        self.home.execute.return_value = '{"success":true}'
        self.tools = [{'type': 'namespace', 'name': 'home_assistant', 'tools': []}]

    def test_tool_result_and_reasoning_are_returned_before_final_speech(self):
        reasoning = {'type': 'reasoning', 'id': 'r', 'summary': [], 'encrypted_content': 'synthetic'}
        chunks = []
        bodies = []
        responses = [stream([reasoning, CALL], 'Checking the light.'), stream([], 'The kitchen light is on.')]
        def request(*args, **kwargs):
            bodies.append(deepcopy(kwargs['body']))
            return responses.pop(0)
        with patch('chatgpt.request', side_effect=request):
            text, _ = self.auth.answer('test-model', [{'role': 'user', 'content': 'Turn on the kitchen light.'}],
                                       chunks.append, home_client=self.home, home_tools=self.tools, web_search=True)
        self.assertEqual(chunks, ['The kitchen light is on.'])
        self.assertEqual(text, chunks[0])
        self.assertEqual(bodies[1]['input'][1:3], [reasoning, CALL])
        self.assertEqual(bodies[1]['input'][-1]['call_id'], CALL['call_id'])
        self.assertEqual(bodies[0]['tools'][0]['type'], 'web_search')
        self.assertNotIn('previous_response_id', bodies[1])

    def test_whole_batch_validation_precedes_execution(self):
        self.home.validate_call.side_effect = [None, ConnectionError('invalid')]
        with patch('chatgpt.request', return_value=stream([CALL, {**CALL, 'call_id': 'second'}])):
            with self.assertRaises(ConnectionError):
                self.auth.answer('test-model', [], lambda _: None, home_client=self.home, home_tools=self.tools)
        self.home.execute.assert_not_called()

    def test_final_output_text_without_deltas_is_used_once(self):
        final = {'type': 'message', 'role': 'assistant', 'content': [
            {'type': 'output_text', 'text': 'The synthetic temperature is 21 C.'}]}
        for home in (None, self.home):
            with self.subTest(home=home is not None), patch('chatgpt.request', return_value=stream([final])):
                chunks = []
                text, _ = self.auth.answer('test-model', [], chunks.append,
                                          home_client=home, home_tools=self.tools if home else None)
                self.assertEqual(chunks, ['The synthetic temperature is 21 C.'])
                self.assertEqual(text, chunks[0])

    def test_items_from_stream_are_used_when_completion_omits_output(self):
        final = {'type': 'message', 'role': 'assistant', 'content': [
            {'type': 'output_text', 'text': 'The synthetic temperature is 21 C.'}]}
        events = [{'type': 'response.output_item.done', 'output_index': 0, 'item': CALL},
                  {'type': 'response.completed', 'response': {}}]
        first = io.BytesIO(''.join('data: ' + json.dumps(event) + '\n\n' for event in events).encode())
        with patch('chatgpt.request', side_effect=[first, stream([final])]):
            text, _ = self.auth.answer('test-model', [], lambda _: None, home_client=self.home, home_tools=self.tools)
        self.assertEqual(text, 'The synthetic temperature is 21 C.')
        self.home.execute.assert_called_once_with(CALL)

    def test_text_done_without_deltas_or_message_is_used(self):
        events = [{'type': 'response.output_text.done', 'text': 'Synthetic reading: 21 C.'},
                  {'type': 'response.completed', 'response': {}}]
        response = io.BytesIO(''.join('data: ' + json.dumps(event) + '\n\n' for event in events).encode())
        chunks = []
        with patch('chatgpt.request', return_value=response):
            text, _ = self.auth.answer('test-model', [], chunks.append, home_client=self.home, home_tools=self.tools)
        self.assertEqual(chunks, [text])
        self.assertEqual(text, 'Synthetic reading: 21 C.')

    def test_empty_post_tool_completion_requests_text_without_repeating_action(self):
        reasoning = {'type': 'reasoning', 'id': 'synthetic-reasoning', 'summary': [], 'encrypted_content': 'synthetic'}
        bodies = []
        responses = [stream([CALL]), stream([reasoning]), stream([], 'Synthetic reading received.')]
        def request(*args, **kwargs):
            bodies.append(deepcopy(kwargs['body']))
            return responses.pop(0)
        with patch('chatgpt.request', side_effect=request):
            text, _ = self.auth.answer('test-model', [], lambda _: None, home_client=self.home, home_tools=self.tools)
        self.assertEqual(text, 'Synthetic reading received.')
        self.assertEqual(bodies[2]['tool_choice'], 'none')
        self.assertEqual(bodies[2]['input'][-1], reasoning)
        self.home.execute.assert_called_once()

    def test_empty_completion_retry_is_bounded(self):
        with patch('chatgpt.request', side_effect=[stream([]), stream([])]) as request:
            with self.assertRaisesRegex(ConnectionError, 'without a text response'):
                self.auth.answer('test-model', [], lambda _: None, home_client=self.home, home_tools=self.tools)
        self.assertEqual(request.call_count, 2)
        self.home.execute.assert_not_called()

    def test_synthesis_continuation_cannot_execute_another_action(self):
        responses = [stream([CALL]), stream([]), stream([{**CALL, 'call_id': 'new_call'}])]
        with patch('chatgpt.request', side_effect=responses):
            with self.assertRaises(ConnectionError):
                self.auth.answer('test-model', [], lambda _: None, home_client=self.home, home_tools=self.tools)
        self.home.execute.assert_called_once()

    def test_cancel_after_first_call_prevents_second(self):
        cancel = threading.Event()
        self.home.execute.side_effect = lambda call: cancel.set() or '{}'
        with patch('chatgpt.request', return_value=stream([CALL, {**CALL, 'call_id': 'second'}])):
            with self.assertRaises(RequestCancelled):
                self.auth.answer('test-model', [], lambda _: None, cancel_event=cancel,
                                 home_client=self.home, home_tools=self.tools)
        self.assertEqual(self.home.execute.call_count, 1)

    def test_tool_error_does_not_request_model_retry(self):
        self.home.execute.side_effect = ConnectionError('Action outcome unknown.')
        with patch('chatgpt.request', return_value=stream([CALL])) as request:
            with self.assertRaises(ConnectionError):
                self.auth.answer('test-model', [], lambda _: None, home_client=self.home, home_tools=self.tools)
        self.assertEqual(request.call_count, 1)


class HttpSettingsTests(unittest.TestCase):
    def test_api_protects_token_and_requires_local_csrf(self):
        import server
        with tempfile.TemporaryDirectory() as directory, patch.object(server, 'HOME_SETTINGS', ConnectionSettings(directory)):
            http = ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
            threading.Thread(target=http.serve_forever, daemon=True).start()
            try:
                url = f'http://127.0.0.1:{http.server_port}/api/home-assistant'
                with urlopen(url) as response:
                    status = json.load(response)
                self.assertFalse(status['enabled'])
                payload = json.dumps({'url': 'http://homeassistant.lan', 'token': 'synthetic-ha-secret', 'enabled': True}).encode()
                with self.assertRaises(HTTPError) as error:
                    urlopen(Request(url, data=payload, headers={'Content-Type': 'application/json'}))
                self.assertEqual(error.exception.code, 403)
                error.exception.close()
                with urlopen(Request(url, data=payload, headers={'X-Local-Token': status['csrf'], 'Content-Type': 'application/json'})) as response:
                    result = response.read()
                self.assertNotIn(b'synthetic-ha-secret', result)
                self.assertTrue(json.loads(result)['enabled'])
                with urlopen(f'http://127.0.0.1:{http.server_port}/home-assistant.js') as response:
                    self.assertIn(b'homeSave', response.read())
            finally:
                http.shutdown()
                http.server_close()


if __name__ == '__main__':
    unittest.main()
