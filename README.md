# Setup (Windows: needs Node LTS, Rust stable, MSVC C++ Build Tools, WebView2)
Extract this archive to `gts-files`, then run next to it:

```powershell
npm create tauri-app@latest gts-configurator -- --template react-ts --manager npm
Copy-Item -Recurse -Force gts-files\gts-configurator\* gts-configurator\
cd gts-configurator
npm install
npm install react@18 react-dom@18 lucide-react "@tauri-apps/api@^2" "@tauri-apps/plugin-dialog@^2"
npm install -D "@types/react@18" "@types/react-dom@18" tailwindcss@3 postcss autoprefixer
Remove-Item src\App.css
npm run tauri dev
npm run tauri build
```

Portable exe: `src-tauri\target\release\gts-configurator.exe`
Installer: `src-tauri\target\release\bundle\nsis\`

Put `configurator_rules.json` next to the exe to override the built-in rules.
The exe's folder must be writable (`configurator_settings.json` is saved there).
