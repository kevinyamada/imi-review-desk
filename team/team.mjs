import {display} from '../view.mjs';
import {unlock} from './snapshot.mjs';

const copy = document.getElementById('copy');
const message = document.getElementById('message');
async function openTeam() {
  const key = location.hash.slice(1);
  if (!key) {
    message.textContent = 'Use the full private link from your teammate to open this dashboard.';
    return;
  }
  try {
    const snapshot = await unlock(key);
    document.getElementById('gate').hidden = true;
    display(snapshot);
    copy.hidden = false;
  } catch {
    document.getElementById('gate').hidden = false;
    message.textContent = 'This team link is incomplete or outdated. Ask your teammate for the full link, including everything after #.';
  }
}
copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    copy.textContent = 'Link copied';
  } catch {
    copy.textContent = 'Copy the full browser address';
  }
  setTimeout(() => { copy.textContent = 'Copy team link'; }, 3200);
};
window.addEventListener('hashchange', () => location.reload());
openTeam();
