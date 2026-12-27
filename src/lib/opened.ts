/** The opening plays once per visit. Some people block storage: then we only remember it until the page is closed */
let played = false;
export const opened = () => { if (played) return true; try { return sessionStorage.getItem('fork.opening') === '1'; } catch { return false; } };
export const setOpened = () => { played = true; try { sessionStorage.setItem('fork.opening', '1'); } catch { /* storage is off */ } };
