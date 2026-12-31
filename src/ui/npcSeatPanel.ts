import { NpcSeatInfo } from '../world3d/types';

export function renderNpcSeatsButton(seats: NpcSeatInfo[], isOpen: boolean): string {
  const occupiedCount = seats.filter((s) => s.occupied).length;
  return `
    <button
      class="standup-btn npc-seats-trigger ${isOpen ? 'is-active' : ''}"
      data-npc-action="toggle-panel"
      title="Gestionar sillas y pingüinos NPC de esta partida"
    >
      <span>🐧 NPCs</span>
      <span class="npc-count-badge">${occupiedCount}/${seats.length}</span>
    </button>
  `;
}

export function renderNpcSeatsModal(
  gameTitle: string,
  seats: NpcSeatInfo[],
  isOpen: boolean,
  helperNote?: string
): string {
  if (!isOpen) return '';
  const occupiedCount = seats.filter((s) => s.occupied).length;
  const allOccupied = occupiedCount === seats.length;
  const noneOccupied = occupiedCount === 0;

  return `
    <div class="modal-backdrop" data-npc-action="close-panel">
      <div class="modal-card npc-seats-modal" role="dialog" aria-modal="true" aria-label="Sillas NPC de ${gameTitle}">
        <div class="modal-header">
          <div>
            <h2>Sillas NPC — ${gameTitle}</h2>
            <p class="npc-modal-sub">${occupiedCount} de ${seats.length} pingüinos sentados en tu partida</p>
          </div>
          <button class="icon-btn" data-npc-action="close-panel" aria-label="Cerrar">✕</button>
        </div>

        <div class="modal-body npc-seats-body">
          <div class="npc-seats-list">
            ${seats
              .map(
                (seat) => `
              <div class="npc-seat-row ${seat.occupied ? 'is-occupied' : 'is-empty'}">
                <div class="npc-seat-info">
                  <div class="npc-seat-title">
                    <span class="npc-seat-dot"></span>
                    <strong>${seat.occupied ? seat.npcName : 'Silla vacía'}</strong>
                    <span class="npc-seat-label">${seat.seatLabel}</span>
                  </div>
                  <div class="npc-seat-meta">
                    ${
                      seat.occupied
                        ? seat.extraInfo ?? 'Sentado en la partida'
                        : `Puedes llamar a ${seat.npcName}`
                    }
                  </div>
                </div>
                <button
                  class="npc-seat-btn ${seat.occupied ? 'is-kick' : 'is-call'}"
                  data-npc-toggle="${seat.seatIndex}"
                  data-npc-next="${seat.occupied ? '0' : '1'}"
                >
                  ${seat.occupied ? 'Echar' : 'Llamar'}
                </button>
              </div>
            `
              )
              .join('')}
          </div>

          ${helperNote ? `<p class="npc-helper-note">${helperNote}</p>` : ''}

          <div class="npc-bulk-actions">
            <button
              class="btn-chip-preset npc-bulk-btn"
              data-npc-all="1"
              ${allOccupied ? 'disabled' : ''}
            >
              Llamar a todos
            </button>
            <button
              class="btn-chip-preset npc-bulk-btn is-danger"
              data-npc-all="0"
              ${noneOccupied ? 'disabled' : ''}
            >
              Vaciar sillas
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

export interface NpcSeatsPanelHandlers {
  onToggleOpen: () => void;
  onClose: () => void;
  onSetSeat: (seatIndex: number, occupied: boolean) => void;
  onSetAll: (occupied: boolean) => void;
}

export function bindNpcSeatsEvents(root: HTMLElement, handlers: NpcSeatsPanelHandlers): void {
  const trigger = root.querySelector<HTMLElement>('[data-npc-action="toggle-panel"]');
  trigger?.addEventListener('click', () => {
    handlers.onToggleOpen();
  });

  root.querySelectorAll<HTMLElement>('[data-npc-action="close-panel"]').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (el.classList.contains('modal-backdrop') && e.target !== el) return;
      handlers.onClose();
    });
  });

  root.querySelectorAll<HTMLButtonElement>('[data-npc-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const seatIndex = Number(btn.dataset.npcToggle);
      const nextOccupied = btn.dataset.npcNext === '1';
      handlers.onSetSeat(seatIndex, nextOccupied);
    });
  });

  root.querySelectorAll<HTMLButtonElement>('[data-npc-all]').forEach((btn) => {
    btn.addEventListener('click', () => {
      handlers.onSetAll(btn.dataset.npcAll === '1');
    });
  });
}
