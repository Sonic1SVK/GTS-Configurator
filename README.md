# Gate to Stars — Starfield Configurator

A lightweight, portable desktop configurator and launcher for the **Gate to Stars (GTS)** Wabbajack modpack, built with **Tauri v2 (Rust + React/TypeScript)**.

It allows players to safely toggle optional mod categories (such as 16:9 vs. 21:9 Ultrawide support, HUD layouts, Alternate Start, RTX 50-series DLSS 5, or Luma HDR) without opening Mod Organizer 2 or risking load order corruption.

---

## Key Features
- **Zero-Maintenance Dynamic Rule Engine:** Reads `modlist.txt` dynamically by MO2 `_separator` names. New mods placed under an existing separator in future modpack updates are automatically detected.
- **Safe MO2 Integration:** Modifies only `+` (enabled) and `-` (disabled) prefixes in `profiles/<active_profile>/modlist.txt`. Never touches `plugins.txt`, `loadorder.txt`, `lockedorder.txt`, or `*` unmanaged entries (MO2 automatically syncs plugins on launch).
- **Custom Mix Protection:** If a user manually customized mods inside a category in MO2, the configurator detects the mixed state and leaves it untouched unless explicitly changed.
- **Process Safety Guard & Backups:** Blocks saving while `ModOrganizer.exe` or `Starfield.exe` is running and automatically creates timestamped backups (`modlist.txt.YYYY_MM_DD_HH_MM_SS.bak`, keeping the last 5).
- **Direct SFSE Launcher:** Saves changes and launches Starfield directly via `ModOrganizer.exe "moshortcut://:SFSE"`.

---

## Integration Guide (For Wabbajack / Modpack Authors)

1. Download the portable **`gts-configurator.exe`** from the [Releases](../../releases) page.
2. Place `gts-configurator.exe` directly into the **modpack root folder** (next to `ModOrganizer.exe`).
3. *(Optional)* Place an external `configurator_rules.json` next to `gts-configurator.exe` to override the built-in rules without recompiling the executable.
4. *(Optional)* Add a desktop/Start Menu shortcut or MO2 executable entry pointing to `gts-configurator.exe`.

---

## How to Add More Optional Mod Sections (No Coding Required)

All UI options are driven by **`configurator_rules.json`**. You do **not** need to touch Rust or React code to add new toggles (e.g., Economy, Survival, Combat AI, ReShade).

### Separator Matching Rule
- In MO2's left pane, find the separator name (e.g., `ECONOMY OVERHAUL`).
- In `modlist.txt`, MO2 stores this line as `ECONOMY OVERHAUL_separator`.
- In `configurator_rules.json`, specify the exact name **without** the `_separator` suffix.

### Rule Templates (Copy & Paste into `"steps": [...]`)

#### 1. Batch On/Off Toggle (`separator_batch_toggle`)
*Enables (`+`) or disables (`-`) every mod under the specified separator at once.*
```json
{
  "id": "economy_overhaul",
  "step": 7,
  "title": "7. Economy & Trade Balance",
  "description": "Adjusts ship registration fees, vendor credits, and loot values.",
  "type": "separator_batch_toggle",
  "separator_name": "EXACT SEPARATOR NAME",
  "enabled_label": "Hardcore Economy (Enabled)",
  "disabled_label": "Vanilla Economy (Disabled)"
}
```

#### 2. Single-Choice Radio Group (`separator_single_radio`)
*Automatically lists every mod under the separator as a radio button (only one can be active).*
```json
{
  "id": "combat_preset",
  "step": 8,
  "title": "8. Combat & AI Preset",
  "description": "Choose one combat overhaul style.",
  "type": "separator_single_radio",
  "separator_name": "EXACT SEPARATOR NAME",
  "allow_none": true,
  "none_label": "Default (None)"
}
```

#### 3. Mutual Exclusion (`conflicts_with`)
To prevent two toggle groups from being enabled simultaneously (e.g., DLSS 5 vs. Luma HDR), add `"conflicts_with": "other_rule_id"` to both rules. Enabling one in the UI automatically switches the other off.

---

## Automated Builds & Releases (GitHub Actions)

Every push to `main` automatically builds both the Windows installer and the portable `gts-configurator.exe` via `.github/workflows/build.yml`.

To publish a new version after updating `configurator_rules.json` or UI assets:
1. Open `.github/workflows/build.yml`.
2. Increment `tagName` and `tag_name` (e.g., from `v0.2.0` to `v0.3.0`).
3. Commit and push to `main` — the new release will appear automatically under **Releases** in ~5 minutes.
