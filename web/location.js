(() => {
  'use strict';
  const el=id=>document.getElementById(id);
  let denied=false,pending=null,revision=0;
  const status=text=>{el('locationStatus').textContent=text;el('locationStatus').hidden=!text;};
  const timezone=()=>{try{return Intl.DateTimeFormat().resolvedOptions().timeZone||'';}catch{return '';}};
  function fallback(reason=''){
    const text=el('staticLocation').value.trim();
    status(reason.trim());
    return text?{mode:'static',text,timezone:timezone()}:null;
  }
  async function resolve(){
    if(!el('browserLocation').checked)return fallback();
    if(denied)return fallback('Přístup k poloze byl odmítnut. ');
    if(!navigator.geolocation||window.isSecureContext===false)return fallback('Poloha prohlížeče není na této adrese dostupná. ');
    const current=revision;
    status('Zjišťuji aktuální polohu prohlížeče…');
    if(!pending){
      pending=new Promise(resolve=>{
        try{
          navigator.geolocation.getCurrentPosition(
            position=>resolve({position}),error=>resolve({error}),
            {enableHighAccuracy:true,timeout:8000,maximumAge:30000});
        }catch(error){resolve({error:{code:0}});}
      }).finally(()=>{pending=null;});
    }
    const result=await pending;
    // A late permission/GPS result must not override a switch back to static mode.
    if(current!==revision||!el('browserLocation').checked)return fallback();
    if(result.error){
      denied=result.error.code===1;
      return fallback(denied?'Přístup k poloze byl odmítnut. ':'Aktuální polohu se nepodařilo zjistit. ');
    }
    const {latitude,longitude,accuracy}=result.position.coords;
    if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)return fallback('Prohlížeč vrátil neplatnou polohu. ');
    status(`Použiji aktuální polohu prohlížeče${Number.isFinite(accuracy)?` (přesnost přibližně ${Math.round(accuracy)} m)`:''}.`);
    const value={mode:'browser',latitude,longitude,timezone:timezone()};
    if(Number.isFinite(accuracy)&&accuracy>=0)value.accuracy=accuracy;
    return value;
  }
  el('browserLocation').addEventListener('change',()=>{
    revision++;denied=false;
    if(el('browserLocation').checked)resolve();else fallback();
  });
  el('staticLocation').addEventListener('input',()=>{if(!el('browserLocation').checked)fallback();});
  if(el('browserLocation').checked)status('Poloha prohlížeče se zjistí při odeslání další otázky.');else fallback();
  window.HlasLocation={resolve};
})();
