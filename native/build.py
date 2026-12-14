#!/usr/bin/env python3
"""Developer-only build; the resulting .app requires no Python/Node/server."""
from pathlib import Path
import subprocess,plistlib,hashlib,json,os,shutil
ROOT=Path(__file__).resolve().parents[1]
import argparse
parser=argparse.ArgumentParser(description='Build RM X in private temporary staging only; never install or create a QA copy.')
parser.add_argument('stage', type=Path)
options=parser.parse_args()
metadata=json.loads((ROOT/'package.json').read_text())
VERSION=metadata['version']
BUILD=metadata['rmxBuild']
STAGE=options.stage.resolve()
TEMP=Path('/private/tmp').resolve()
if not STAGE.is_relative_to(TEMP) or STAGE.name!='RM X.app' or STAGE.exists():
    parser.error('Supply a new RM X.app slot inside a private temporary directory')
(STAGE/'Contents/MacOS').mkdir(parents=True,exist_ok=True)
web=STAGE/'Contents/Resources/Web';web.mkdir(parents=True,exist_ok=True)
subprocess.run(['node',str(ROOT/'scripts/bundle-web.mjs'),str(web/'index.html'),'macos'],check=True)
info={'CFBundleExecutable':'RMX','CFBundleIdentifier':'local.rmx.planner','CFBundleName':'RM X','CFBundleDisplayName':'RM X','CFBundlePackageType':'APPL','CFBundleShortVersionString':VERSION,'CFBundleVersion':BUILD,'LSMinimumSystemVersion':'13.0','NSHighResolutionCapable':True,'NSPrincipalClass':'NSApplication','LSApplicationCategoryType':'public.app-category.productivity','NSHumanReadableCopyright':'RM X · Локальный личный планировщик'}
info['CFBundleIconFile']='RMX.icns'
shutil.copy2(ROOT/'design/icons/01-rhythm/RMX.icns',STAGE/'Contents/Resources/RMX.icns')
sources={str(p.relative_to(ROOT)):hashlib.sha256(p.read_bytes()).hexdigest() for folder in ['src','native'] for p in sorted((ROOT/folder).glob('*')) if p.is_file()}
(STAGE/'Contents/Resources/build-info.json').write_text(json.dumps({'version':VERSION,'build':BUILD,'sources':sources},indent=2))
(STAGE/'Contents/Info.plist').write_bytes(plistlib.dumps(info))
env=dict(os.environ);env['CLANG_MODULE_CACHE_PATH']=str(STAGE.parent/'module-cache');env['SWIFT_MODULECACHE_PATH']=env['CLANG_MODULE_CACHE_PATH']
subprocess.run(['xcrun','swiftc','-parse-as-library','-O','-target','arm64-apple-macos13.0','-module-cache-path',env['CLANG_MODULE_CACHE_PATH'],'-framework','AppKit','-framework','WebKit',str(ROOT/'native/App.swift'),str(ROOT/'native/Update.swift'),str(ROOT/'native/NativeStore.swift'),str(ROOT/'native/InstanceGuard.swift'),str(ROOT/'native/WorkspaceStore.swift'),str(ROOT/'native/PreferencesStore.swift'),str(ROOT/'native/NativeChrome.swift'),str(ROOT/'native/PanelLayout.swift'),str(ROOT/'native/NativeFilterDialog.swift'),str(ROOT/'native/ExcelSaveRequest.swift'),'-o',str(STAGE/'Contents/MacOS/RMX')],check=True,env=env)
subprocess.run(['codesign','--force','--sign','-','--identifier','local.rmx.planner','--timestamp=none',str(STAGE)],check=True)
subprocess.run(['codesign','--verify','--deep','--strict',str(STAGE)],check=True)
print(STAGE)
