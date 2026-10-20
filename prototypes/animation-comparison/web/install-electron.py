"""Fallback for Node26 extract-zip quitting before extraction on this host."""
import pathlib,zipfile,subprocess
root=pathlib.Path(__file__).resolve().parent
p=root/'node_modules/electron'
if not (p/'path.txt').exists():
 subprocess.run(['node',str(p/'install.js')],check=True)
 if not (p/'path.txt').exists():
  archive=next(pathlib.Path.home().glob('.cache/electron/*/electron-v39.0.0-linux-x64.zip'))
  zipfile.ZipFile(archive).extractall(p/'dist')
  (p/'path.txt').write_text('electron')
  for f in ['electron','chrome-sandbox','chrome_crashpad_handler']:(p/'dist'/f).chmod(0o755)
