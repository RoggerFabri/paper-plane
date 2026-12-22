// The menu's scene row: one compact group of buttons, a scene each. A click (pointer, touch, or the
// remote's OK on a focused button, fired as a click by the main input layer) chooses that scene;
// Left/Right only moves focus between the choices, never selects — Enter/Space belong to the main
// Input, which clicks whatever button holds focus. The chosen button carries aria-pressed="true";
// select() restates the choice in place (attribute flips, no rebuild) for scene changes made
// elsewhere, and choosing the scene already in flight is a no-op.
export function createScenePicker(label, choices, selectedId, onSelect) {
  const element = document.createElement('div');
  element.className = 'scene-picker';
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', label);
  let selected = selectedId;
  const buttons = choices.map(([id, name]) => {
    const b = document.createElement('button');
    b.textContent = name;
    b.dataset.scene = id;
    b.setAttribute('aria-pressed', String(id === selected));
    b.addEventListener('click', () => {
      // Pointer taps do not always focus; keep focus steady on the button that was chosen.
      b.focus();
      if (id === selected) return;
      select(id);
      onSelect(id);
    });
    element.append(b);
    return b;
  });

  element.addEventListener('keydown', (e) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const at = buttons.indexOf(document.activeElement);
    // Clamp at the ends, like the menu's Up/Down; from no focus, enter at the near end.
    const next = at < 0
      ? buttons[step > 0 ? 0 : buttons.length - 1]
      : buttons[Math.max(0, Math.min(buttons.length - 1, at + step))];
    next.focus();
  });

  // Restate the chosen scene without re-rendering: only the aria-pressed flags change. An id that
  // is not one of the choices is ignored, and the current scene is left untouched.
  function select(id) {
    if (!buttons.some((b) => b.dataset.scene === id) || id === selected) return;
    selected = id;
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.scene === id));
  }

  return { element, select };
}