"""Restore an offline backup into a new empty directory."""
import argparse
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from file_storage import restore_backup

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('backup_directory')
    parser.add_argument('name', help='YYYY-MM-DD.zip')
    parser.add_argument('destination', help='new empty directory')
    args = parser.parse_args()
    restore_backup(args.backup_directory, args.name, args.destination)
    print('Obnova dokončena do: ' + str(Path(args.destination).resolve()))
