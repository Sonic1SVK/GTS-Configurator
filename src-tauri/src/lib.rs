use serde::Serialize;
use serde_json::{json, Value};
use std::{collections::HashMap, fs, path::{Path, PathBuf}, process::Command};
type Res<T> = Result<T, String>;
type Selections = HashMap<String, Option<String>>;
const DEFAULT_RULES: &str = include_str!("../../configurator_rules.json");
fn err<E: std::fmt::Display>(e: E) -> String { e.to_string() }
fn app_dir() -> PathBuf { std::env::current_exe().ok().and_then(|p| p.parent().map(Path::to_path_buf)).unwrap_or_default() }
fn settings_path() -> PathBuf { app_dir().join("configurator_settings.json") }
fn is_root(p: &Path) -> bool { p.join("ModOrganizer.exe").is_file() }
fn find_root() -> Option<PathBuf> {
    let saved = fs::read_to_string(settings_path()).ok().and_then(|s| serde_json::from_str::<Value>(&s).ok()).and_then(|v| v["root"].as_str().map(PathBuf::from));
    let cwd = std::env::current_dir().unwrap_or_default();
    let exe = app_dir();
    saved.into_iter().chain([cwd.clone(), cwd.join(".."), exe.clone(), exe.join("..")]).find(|p| is_root(p))
}
fn load_rules() -> Res<Value> {
    let path = app_dir().join("configurator_rules.json");
    let text = if path.exists() { fs::read_to_string(path).map_err(err)? } else { DEFAULT_RULES.into() };
    serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(|e| format!("configurator_rules.json: {e}"))
}
fn decode_qt(s: &str) -> String {
    let (b, mut out, mut i) = (s.as_bytes(), Vec::new(), 0);
    while i < b.len() {
        if b[i] == b'\\' && i + 1 < b.len() {
            if b[i + 1] == b'x' { if let Some(v) = s.get(i + 2..i + 4).and_then(|h| u8::from_str_radix(h, 16).ok()) { out.push(v); i += 4; continue; } }
            out.push(b[i + 1]); i += 2; continue;
        }
        out.push(b[i]); i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}
fn profile(root: &Path) -> Res<String> {
    let ini = fs::read_to_string(root.join("ModOrganizer.ini")).map_err(|e| format!("ModOrganizer.ini: {e}"))?;
    let mut general = false;
    for line in ini.lines().map(|l| l.trim_start_matches('\u{feff}').trim()) {
        if line.starts_with('[') { general = line == "[General]"; continue; }
        if !general { continue; }
        if let Some(("selected_profile", v)) = line.split_once('=') {
            let v = v.strip_prefix("@ByteArray(").and_then(|x| x.strip_suffix(')')).unwrap_or(v);
            return Ok(decode_qt(v));
        }
    }
    Err("selected_profile not found in ModOrganizer.ini".into())
}
fn modlist_path(root: &Path) -> Res<PathBuf> { Ok(root.join("profiles").join(profile(root)?).join("modlist.txt")) }
fn parse(line: &str) -> (char, &str) {
    let l = line.trim_start_matches('\u{feff}').trim_end_matches(['\r', '\n']);
    let mut c = l.chars(); let p = c.next().unwrap_or('#'); (p, c.as_str())
}
fn protected(name: &str) -> bool { name.starts_with("[NoDelete]") }
fn togglable(line: &str) -> bool { let (p, n) = parse(line); (p == '+' || p == '-') && !protected(n) && !n.ends_with("_separator") }
fn under(lines: &[String], sep: &str) -> Option<Vec<usize>> {
    let target = format!("{sep}_separator");
    let at = lines.iter().position(|l| parse(l).1.trim_start_matches("[NoDelete]").trim_start() == target)?;
    Some((0..at).rev().take_while(|&i| !parse(&lines[i]).1.ends_with("_separator")).filter(|&i| togglable(&lines[i])).collect())
}
fn set(line: &mut String, on: bool) {
    if !togglable(line) { return; }
    let at = if line.starts_with('\u{feff}') { 3 } else { 0 };
    line.replace_range(at..at + 1, if on { "+" } else { "-" });
}
fn named(lines: &[String], names: &Value) -> Vec<usize> {
    let names: Vec<&str> = names.as_array().into_iter().flatten().filter_map(Value::as_str).collect();
    (0..lines.len()).filter(|&i| togglable(&lines[i]) && names.contains(&parse(&lines[i]).1)).collect()
}
fn read_lines(path: &Path) -> Res<Vec<String>> { Ok(fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))?.split_inclusive('\n').map(String::from).collect()) }
fn clean_bbcode(raw: &str) -> String {
    let s = raw.trim_matches('"').replace("\\n", " ").replace("<br />", " ").replace("<br/>", " ").replace("<br>", " ");
    let (mut out, mut in_tag) = (String::with_capacity(s.len()), false);
    for ch in s.chars() { if ch == '[' || ch == '<' { in_tag = true; continue; } if ch == ']' || ch == '>' { in_tag = false; continue; } if !in_tag { out.push(ch); } }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}
#[derive(Serialize, Clone, Default)] struct ModMeta { description: String, nexus_url: String, version: String }
fn read_mod_meta(root: &Path, mod_name: &str) -> Option<ModMeta> {
    let ini = fs::read_to_string(root.join("mods").join(mod_name).join("meta.ini")).ok()?;
    let (mut meta, mut mod_id) = (ModMeta::default(), String::new());
    for l in ini.lines().map(str::trim) {
        if let Some(v) = l.strip_prefix("nexusDescription=") { meta.description = clean_bbcode(v); }
        else if let Some(v) = l.strip_prefix("modid=") { mod_id = v.trim().to_string(); }
        else if let Some(v) = l.strip_prefix("version=") { meta.version = v.trim().to_string(); }
        else if let Some(v) = l.strip_prefix("url=") { if !v.trim().is_empty() { meta.nexus_url = v.trim().to_string(); } }
    }
    if meta.nexus_url.is_empty() && !mod_id.is_empty() && mod_id != "0" { meta.nexus_url = format!("https://{}/starfield/mods/{}", "https://nexusmods.com", mod_id); }
    if meta.description.is_empty() && meta.nexus_url.is_empty() { None } else { Some(meta) }
}
#[derive(Serialize)] struct State { rules: Value, root: Option<String>, profile: String, selections: Selections, options: HashMap<String, Vec<String>>, meta: HashMap<String, ModMeta>, missing: Vec<String> }
#[tauri::command] fn load() -> Res<State> {
    let mut s = State { rules: load_rules()?, root: None, profile: String::new(), selections: HashMap::new(), options: HashMap::new(), meta: HashMap::new(), missing: vec![] };
    let Some(root) = find_root() else { return Ok(s) };
    s.profile = profile(&root)?; let lines = read_lines(&modlist_path(&root)?)?; s.root = Some(root.display().to_string());
    let on = |i: &usize| parse(&lines[*i]).0 == '+';
    for step in s.rules["steps"].as_array().ok_or("rules: steps missing")? {
        let id = step["id"].as_str().ok_or("rules: step id missing")?.to_string();
        let stype = step["type"].as_str();
        if let Some(primary) = step["meta_mod"].as_str().or_else(|| step["mod_names"].as_array().and_then(|a| a.first()).and_then(Value::as_str)) {
            if let Some(m) = read_mod_meta(&root, primary) { s.meta.insert(id.clone(), m); }
        }
        if stype == Some("mod_list_toggle") {
            let mods = named(&lines, &step["mod_names"]);
            if mods.is_empty() { s.missing.push(id); continue; }
            let value = if mods.iter().all(on) { Some("on".into()) } else if mods.iter().all(|i| !on(i)) { Some("off".into()) } else { None };
            s.selections.insert(id, value); continue;
        }
        let Some(mods) = under(&lines, step["separator_name"].as_str().unwrap_or_default()) else { s.missing.push(id); continue; };
        let value = match stype {
            Some("aspect_ratio_switch") => { let narrow = named(&lines, &step["sixteen_nine_only_mods"]); if mods.iter().all(|i| !on(i)) && narrow.iter().all(on) { Some("16_9") } else if mods.iter().all(on) && narrow.iter().all(|i| !on(i)) { Some("21_9") } else { None }.map(String::from) }
            Some("separator_single_radio") => { s.options.insert(id.clone(), mods.iter().map(|&i| parse(&lines[i]).1.to_string()).collect()); let active: Vec<_> = mods.iter().filter(|i| on(i)).collect(); match active.as_slice() { [] => Some(String::new()), [i] => Some(parse(&lines[**i]).1.into()), _ => None } }
            _ if mods.iter().all(on) && !mods.is_empty() => Some("on".into()), _ if mods.iter().all(|i| !on(i)) => Some("off".into()), _ => None,
        };
        s.selections.insert(id, value);
    }
    Ok(s)
}
#[tauri::command] fn set_root(path: String) -> Res<()> { if !is_root(Path::new(&path)) { return Err("ModOrganizer.exe was not found in that folder.".into()); } fs::write(settings_path(), json!({ "root": path }).to_string()).map_err(err) }
#[tauri::command] fn running() -> Vec<String> { let sys = sysinfo::System::new_all(); ["ModOrganizer.exe", "Starfield.exe"].into_iter().filter(|t| { let t_low = t.to_lowercase(); sys.processes().values().any(|p| p.name().to_string_lossy().to_lowercase() == t_low || p.cmd().first().is_some_and(|a| a.to_string_lossy().to_lowercase().ends_with(&t_low))) }).map(String::from).collect() }
fn backup(path: &Path) -> Res<()> { let dir = path.parent().ok_or("no profile folder")?; let dest = dir.join(format!("modlist.txt.{}.bak", chrono::Local::now().format("%Y_%m_%d_%H_%M_%S"))); if !dest.exists() { fs::copy(path, dest).map_err(err)?; } let mut old: Vec<PathBuf> = fs::read_dir(dir).map_err(err)?.flatten().map(|e| e.path()).filter(|p| p.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.len() == "modlist.txt.0000_00_00_00_00_00.bak".len() && n.starts_with("modlist.txt.2") && n.ends_with(".bak"))).collect(); old.sort(); for p in old.iter().rev().skip(5) { fs::remove_file(p).map_err(err)?; } Ok(()) }
#[tauri::command] fn save(selections: Selections, launch: bool) -> Res<()> {
    let busy = running(); if !busy.is_empty() { return Err(format!("Close {} first.", busy.join(" and "))); }
    if launch && !cfg!(windows) { return Err("Launching is Windows only.".into()); }
    let root = find_root().ok_or("Modpack folder not found.")?; let rules = load_rules()?; let path = modlist_path(&root)?; let mut lines = read_lines(&path)?; let original = lines.concat();
    let steps = rules["steps"].as_array().ok_or("rules: steps missing")?; let chosen = |id: &str| selections.get(id).and_then(|v| v.as_deref());
    for step in steps {
        let id = step["id"].as_str().unwrap_or_default(); let Some(value) = chosen(id) else { continue };
        if let Some(other) = step["conflicts_with"].as_str() { if value == "on" && chosen(other) == Some("on") { return Err(format!("{id} and {other} cannot both be enabled.")); } }
        if step["type"].as_str() == Some("mod_list_toggle") { for i in named(&lines, &step["mod_names"]) { set(&mut lines[i], value == "on"); } continue; }
        let Some(mods) = under(&lines, step["separator_name"].as_str().unwrap_or_default()) else { continue };
        match step["type"].as_str() {
            Some("aspect_ratio_switch") => { for i in mods { set(&mut lines[i], value == "21_9"); } for i in named(&lines, &step["sixteen_nine_only_mods"]) { set(&mut lines[i], value == "16_9"); } }
            Some("separator_single_radio") => for i in mods { let pick = parse(&lines[i]).1 == value; set(&mut lines[i], pick); },
            _ => for i in mods { set(&mut lines[i], value == "on"); },
        }
    }
    let updated = lines.concat(); if updated != original { backup(&path)?; let tmp = path.with_extension("tmp"); fs::write(&tmp, updated).map_err(err)?; fs::rename(&tmp, &path).map_err(err)?; }
    if launch { let shortcut = rules["launch_shortcut"].as_str().unwrap_or("SFSE"); Command::new(root.join("ModOrganizer.exe")).arg(format!("moshortcut://:{shortcut}")).current_dir(&root).spawn().map_err(|e| format!("Saved, but MO2 did not start: {e}"))?; }
    Ok(())
}
pub fn run() { tauri::Builder::default().plugin(tauri_plugin_dialog::init()).invoke_handler(tauri::generate_handler![load, set_root, running, save]).run(tauri::generate_context!()).expect("failed to start"); }
