// Единственная точка доступа к ОС из интерфейса: команды Rust-стороны (src-tauri) и её события.
const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;

export const api = {
  getSettings: () => invoke('get_settings'),
  setLanguage: (language, labels) => invoke('set_language', { language, labels }),
  setGlobalHotkey: (action, accelerator) => invoke('set_global_hotkey', { action, accelerator }),
  setAutostart: (enabled) => invoke('set_autostart', { enabled }),
  setAutoUpdate: (enabled) => invoke('set_auto_update', { enabled }),
  setUpdateChannel: (channel) => invoke('set_update_channel', { channel }),
  setStatistics: (enabled) => invoke('set_statistics', { enabled }),
  copyInstallId: (previous) => invoke('copy_install_id', { previous }),
  forgetPreviousInstallId: () => invoke('forget_previous_install_id'),
  openLink: (kind, language) => invoke('open_link', { kind, language }),
  sendFeedback: (message, email, image, language) => invoke('send_feedback', { message, email, image, language }),
  copyDetails: (language) => invoke('copy_details', { language }),
  licences: () => invoke('about_licences'),
  resetSettings: () => invoke('reset_settings'),
  exportData: () => invoke('export_data'),
  deleteData: () => invoke('delete_data'),
  setKeys: (keys) => invoke('set_keys', { keys }),
  setTapKey: (key) => invoke('set_tap_key', { key }),
  setHoldKey: (key) => invoke('set_hold_key', { key }),
  setOnboarded: (done) => invoke('set_onboarded', { done }),
  setPassThrough: (enabled, panel) => invoke('set_pass_through', { enabled, panel }),
  focus: () => invoke('focus_window'),
  hide: () => invoke('hide_overlay'),
  quit: () => invoke('quit'),
  checkUpdate: () => invoke('check_update'),
  installUpdate: () => invoke('install_update'),
  captureScreen: () => invoke('capture_screen'),
  // Байты PNG — телом запроса (без JSON); имя — подсказка для диалога, в заголовке только ASCII.
  savePng: (bytes, name) => invoke('save_png', bytes, { headers: { 'x-file-name': encodeURIComponent(name) } }),
  openPng: () => invoke('open_png'),
  copyImage: (rgba, width, height) => invoke('copy_image', rgba, { headers: { 'x-width': String(width), 'x-height': String(height) } }),
  on: (event, handler) => listen(event, (e) => handler(e.payload)),
};
