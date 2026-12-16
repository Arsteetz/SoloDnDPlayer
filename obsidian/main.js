// The Obsidian plugin: the tracker's page (APP_HTML, put in front of this file by tools/make-obsidian.js) in a tab.
// obsidian/frame.js, inside the page, sends its saves and downloads here through the frame's dndHost.
const { Plugin, ItemView, Notice, PluginSettingTab, Setting, TFile, normalizePath } = require('obsidian');
const VIEW = 'dnd-character-tracker';

class TrackerView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.plugin = plugin; }
  getViewType() { return VIEW; }
  getDisplayText() { return 'D&D Tracker'; }
  getIcon() { return 'dices'; }
  async onOpen() {
    this.contentEl.empty(); this.contentEl.addClass('dnd-tracker-view');
    const f = this.contentEl.createEl('iframe');
    f.dndHost = this.plugin.host; f.srcdoc = APP_HTML;
  }
  async onClose() { await this.plugin.flush(); }
}

module.exports = class DndTrackerPlugin extends Plugin {
  async onload() {
    this.data = Object.assign({ folder: 'D&D Tracker', store: {} }, await this.loadData());
    this.host = { store: this.data.store, changed: () => this.queueSave(), save: (name, text) => this.saveFile(name, text) };
    this.registerView(VIEW, leaf => new TrackerView(leaf, this));
    this.addRibbonIcon('dices', 'Open D&D Tracker', () => this.open());
    this.addCommand({ id: 'open', name: 'Open', callback: () => this.open() });
    this.addSettingTab(new TrackerSettings(this.app, this));
  }
  onunload() { this.flush(); }
  // One tracker tab: two would each keep their own copy of the heroes and overwrite each other's saves.
  async open() {
    let leaf = this.app.workspace.getLeavesOfType(VIEW)[0];
    if (!leaf) { leaf = this.app.workspace.getLeaf('tab'); await leaf.setViewState({ type: VIEW, active: true }); }
    this.app.workspace.revealLeaf(leaf);
  }
  queueSave() { clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 1000); }
  async flush() { if (this.timer == null) return; clearTimeout(this.timer); this.timer = null; await this.saveData(this.data); }
  // A download from the tracker (journal .md, hero or campaign .json) becomes a file in the tracker's folder; a note opens.
  async saveFile(name, text) {
    const vault = this.app.vault, dir = normalizePath(this.data.folder || 'D&D Tracker'), dot = name.lastIndexOf('.');
    const base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
    if (!vault.getAbstractFileByPath(dir)) await vault.createFolder(dir);
    let path = `${dir}/${name}`; for (let i = 1; vault.getAbstractFileByPath(path); i++) path = `${dir}/${base} ${i}${ext}`;   // never overwrite a note you may have edited
    const file = await vault.create(path, text);
    if (ext === '.md') await this.app.workspace.getLeaf('tab').openFile(file); else new Notice(`Saved ${path}`);
  }
};

class TrackerSettings extends PluginSettingTab {
  constructor(app, plugin) { super(app, plugin); this.plugin = plugin; }
  display() {
    this.containerEl.empty();
    new Setting(this.containerEl).setName('Folder for exports')
      .setDesc('Journal exports, hero exports and campaign backups are saved here.')
      .addText(t => t.setPlaceholder('D&D Tracker').setValue(this.plugin.data.folder)
        .onChange(async v => { this.plugin.data.folder = v.trim() || 'D&D Tracker'; await this.plugin.saveData(this.plugin.data); }));
  }
}
