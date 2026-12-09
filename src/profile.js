// Remembers the player's nickname + emoji between visits (localStorage) and within the tab (sessionStorage).
const NAME = 'hadilemma.name';
const AVATAR = 'hadilemma.avatar';

const read = (key) => {
  try { return sessionStorage.getItem(key) || localStorage.getItem(key) || ''; } catch { return ''; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, value); sessionStorage.setItem(key, value); } catch { /* private mode */ }
};

export const loadProfile = () => ({ name: read(NAME), avatar: read(AVATAR) });
export const saveName = (name) => write(NAME, name);
export const saveAvatar = (avatar) => write(AVATAR, avatar);
