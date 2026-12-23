import {display} from './view.mjs';

const el = id => document.getElementById(id);

// The page always opens on a dashboard. A team link carries the key that unlocks
// the December figures; without one, the page shows invented example clients.
async function open() {
  const key = location.hash.slice(1);
  if (key) {
    try {
      const {unlock} = await import('./team/snapshot.mjs');
      display(await unlock(key), 'team');
      el('copy').hidden = false;
      return;
    } catch (error) {
      console.error(error);
      el('notice').textContent = 'This team link is incomplete. Showing example clients instead.';
      el('notice').hidden = false;
    }
  }
  display((await import('./example.mjs')).default, 'example');
}

el('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    el('copy').textContent = 'Link copied';
  } catch {
    el('copy').textContent = 'Copy the browser address';
  }
  setTimeout(() => { el('copy').textContent = 'Copy team link'; }, 3200);
};
window.addEventListener('hashchange', () => location.reload());
open();
