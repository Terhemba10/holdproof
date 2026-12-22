const button = document.getElementById('menu-button');
const menu = document.getElementById('menu');

function setOpen(open) {
  button.setAttribute('aria-expanded', String(open));
  button.textContent = open ? 'Close' : 'Menu';
  menu.classList.toggle('open', open);
}

button.addEventListener('click', () => setOpen(button.getAttribute('aria-expanded') !== 'true'));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menu.classList.contains('open')) {
    setOpen(false);
    button.focus();
  }
});
