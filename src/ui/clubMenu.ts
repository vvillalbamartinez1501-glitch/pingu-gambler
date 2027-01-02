/**
 * Shared Club Token & Brass utility menu helper for mobile ergonomics.
 * On desktop (>= 640px), buttons render inline in .hud-actions.
 * On mobile (< 640px), secondary controls collapse into a compact corner drawer.
 */

const boundRoots = new WeakSet<HTMLElement>();

export interface UtilityGroupOptions {
  hasBadge?: boolean;
  ariaLabel?: string;
}

export function renderUtilityGroup(
  itemsHtml: string,
  opts: UtilityGroupOptions = {}
): string {
  const label = opts.ariaLabel ?? 'Menú de utilidades';
  const badge = opts.hasBadge
    ? '<span class="pg-menu-badge" aria-hidden="true"></span>'
    : '';
  return `
    <div class="pg-util-group" data-pg-util-group>
      <button
        type="button"
        class="pg-menu-toggle"
        data-pg-util-toggle
        aria-expanded="false"
        aria-label="${label}"
        title="${label}"
      >☰${badge}</button>
      <div class="pg-util-panel" data-pg-util-panel>
        ${itemsHtml}
      </div>
    </div>
  `;
}

export function bindUtilityGroup(root: HTMLElement): void {
  const toggleBtn = root.querySelector<HTMLButtonElement>('[data-pg-util-toggle]');
  const group = root.querySelector<HTMLElement>('[data-pg-util-group]');
  if (!toggleBtn || !group) return;

  const closeMenu = () => {
    group.classList.remove('is-open');
    toggleBtn.setAttribute('aria-expanded', 'false');
  };

  toggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = group.classList.toggle('is-open');
    toggleBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  });

  const panel = group.querySelector<HTMLElement>('[data-pg-util-panel]');
  panel?.addEventListener('click', () => {
    closeMenu();
  });

  if (!boundRoots.has(root)) {
    boundRoots.add(root);
    document.addEventListener('click', (e) => {
      const currentGroup = root.querySelector<HTMLElement>('[data-pg-util-group]');
      const currentToggle = root.querySelector<HTMLButtonElement>('[data-pg-util-toggle]');
      if (!currentGroup || !currentToggle) return;
      if (currentGroup.classList.contains('is-open') && !currentGroup.contains(e.target as Node)) {
        currentGroup.classList.remove('is-open');
        currentToggle.setAttribute('aria-expanded', 'false');
      }
    });
  }
}
