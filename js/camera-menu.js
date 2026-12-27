// ======================================================
// MENU DE CÂMERA (pausa > CÂMERA)
// ======================================================
// Painel lateral com prévia ao vivo: o jogo fica congelado (matchState
// PAUSED, loop principal parado) e este módulo redesenha a cena parada a
// cada quadro com a câmera em prévia, para a troca aparecer na hora.
// Setas navegam/trocam, Enter confirma e volta à pausa, Esc cancela e
// volta à câmera anterior. A câmera confirmada e a "Minha Câmera" ficam
// salvas em localStorage (ver motor em match.js).
let cameraMenuOpen = false;
let cameraMenuMode = 'list';       // 'list' | 'manual'
let cameraMenuIndex = 0;           // item selecionado na lista
let cameraManualRow = 0;           // linha selecionada no manual
let cameraManualDraft = null;      // parâmetros em edição no manual
let cameraPreviewRaf = null;
let cameraJustSaved = false;

const cameraPanelEl = document.getElementById('camera-panel');
const cameraListEl = document.getElementById('camera-list');
const cameraManualEl = document.getElementById('camera-manual');
const cameraNoteEl = document.getElementById('camera-note');
const btnPauseCameraEl = document.getElementById('btn-pause-camera');

function cameraMenuItems() {
    const items = CAMERA_PRESETS.map(c => ({ id: c.id, name: c.name, desc: c.desc }));
    if (cameraMyParams) items.push({ id: 'minha', name: 'MINHA CÂMERA', desc: 'Sua configuração salva' });
    items.push({ id: 'manual', name: 'MANUAL', desc: 'Altura, zoom, ângulo, direção e mais' });
    return items;
}
function cameraDisplayName(id) {
    if (id === 'manual') return 'MANUAL';
    if (id === 'minha') return 'MINHA CÂMERA';
    const preset = CAMERA_PRESETS.find(c => c.id === id);
    return preset ? preset.name : 'CLÁSSICA 96';
}
function refreshCameraButtonLabel() {
    if (btnPauseCameraEl) btnPauseCameraEl.textContent = '📷 CÂMERA: ' + cameraDisplayName(cameraSelectedId);
}

function renderCameraList() {
    const items = cameraMenuItems();
    cameraListEl.innerHTML = '';
    items.forEach((item, i) => {
        const btn = document.createElement('button');
        btn.className = 'camera-item' + (i === cameraMenuIndex ? ' selected' : '');
        btn.dataset.cameraId = item.id;
        const current = item.id === cameraSelectedId ? ' <span class="camera-current">● ATUAL</span>' : '';
        btn.innerHTML = '<span>' + item.name + current + '</span><small>' + item.desc + '</small>';
        btn.addEventListener('click', () => selectCameraItem(i));
        btn.addEventListener('dblclick', () => { selectCameraItem(i); activateCameraItem(); });
        cameraListEl.appendChild(btn);
    });
    cameraListEl.style.display = cameraMenuMode === 'list' ? 'flex' : 'none';
    cameraManualEl.style.display = cameraMenuMode === 'manual' ? 'flex' : 'none';
    const sel = cameraListEl.querySelector('.camera-item.selected');
    if (sel) sel.scrollIntoView({ block: 'nearest' });
}

const CAMERA_MANUAL_ROWS = [
    { key: 'height', label: 'ALTURA', min: 0, max: 100, step: 5,
      fmt: v => v + '%', hint: 'baixa → quase de cima' },
    { key: 'zoom', label: 'ZOOM', min: 35, max: 180, step: 5,
      fmt: v => v + '%' },
    { key: 'angle', label: 'ÂNGULO', min: -90, max: 35, step: 5,
      fmt: v => Math.round(v) + '°', hint: '-90 vertical · 0 lateral · 18 diagonal' },
    { key: 'inverted', label: 'DIREÇÃO', toggle: true,
      fmt: v => v ? 'INVERTIDA' : 'NORMAL' },
    { key: 'focus', label: 'FOCO', min: -100, max: 100, step: 10,
      fmt: v => v === 0 ? 'NA BOLA' : (v > 0 ? 'ADIANTADO ' + v : 'ATRASADO ' + (-v)) },
    { key: 'smooth', label: 'SUAVIDADE', min: 0, max: 100, step: 5,
      fmt: v => v + '%', hint: 'deslize atrás da bola' },
    { key: 'dyn', label: 'ZOOM DINÂMICO', toggle: true,
      fmt: v => v ? 'LIGADO' : 'DESLIGADO' },
    { key: 'dynAmt', label: 'INTENSIDADE DINÂMICA', min: 0, max: 100, step: 10,
      fmt: v => v + '%' },
    { key: '__save', label: 'SALVAR COMO MINHA CÂMERA', action: true },
    { key: '__restore', label: 'RESTAURAR PADRÃO', action: true },
];

function renderCameraManual() {
    cameraManualEl.innerHTML = '';
    CAMERA_MANUAL_ROWS.forEach((row, i) => {
        if (row.action) {
            const btn = document.createElement('button');
            btn.className = 'camera-action-btn' + (i === cameraManualRow ? ' selected' : '');
            btn.textContent = row.label;
            btn.addEventListener('click', () => { cameraManualRow = i; runCameraManualAction(row.key); });
            cameraManualEl.appendChild(btn);
            return;
        }
        const wrap = document.createElement('div');
        wrap.className = 'camera-row' + (i === cameraManualRow ? ' selected' : '');
        const value = cameraManualDraft[row.key];
        const pct = row.toggle ? (value ? 100 : 0)
            : clamp((value - row.min) / (row.max - row.min) * 100, 0, 100);
        wrap.innerHTML =
            '<div class="camera-row-label">' + row.label +
            (row.hint ? '<br><small style="color:#c9b6ff;font-family:Rajdhani,sans-serif;font-size:11px;">' + row.hint + '</small>' : '') +
            '</div>' +
            '<div class="camera-row-value">' + row.fmt(value) + '</div>' +
            '<div class="camera-row-btns">' +
            '<button class="camera-step-btn" data-dir="-1" aria-label="diminuir">−</button>' +
            '<button class="camera-step-btn" data-dir="1" aria-label="aumentar">+</button></div>' +
            '<div class="camera-row-bar"><i style="width:' + pct + '%"></i></div>';
        wrap.addEventListener('click', () => { cameraManualRow = i; renderCameraManual(); });
        wrap.querySelectorAll('.camera-step-btn').forEach(b => {
            b.addEventListener('click', (ev) => {
                ev.stopPropagation();
                cameraManualRow = i;
                adjustCameraManualRow(parseInt(b.dataset.dir, 10));
            });
        });
        cameraManualEl.appendChild(wrap);
    });
    cameraListEl.style.display = 'none';
    cameraManualEl.style.display = 'flex';
    const sel = cameraManualEl.querySelector('.selected');
    if (sel) sel.scrollIntoView({ block: 'nearest' });
}

function selectCameraItem(i) {
    const items = cameraMenuItems();
    cameraMenuIndex = ((i % items.length) + items.length) % items.length;
    const item = items[cameraMenuIndex];
    setPreviewCamera(item.id, cameraParamsForId(item.id));
    if (cameraNoteEl) cameraNoteEl.textContent = item.name + ' — Enter confirma, Esc cancela.';
    renderCameraList();
    drawCameraPreviewFrame();
}

function activateCameraItem() {
    const item = cameraMenuItems()[cameraMenuIndex];
    if (item.id === 'manual') {
        cameraMenuMode = 'manual';
        cameraManualDraft = { ...cameraManualParams };
        cameraManualRow = 0;
        setPreviewCamera('manual', cameraManualDraft);
        if (cameraNoteEl) cameraNoteEl.textContent = 'MANUAL — setas esquerda/direita ajustam com prévia ao vivo. Enter confirma, Esc cancela.';
        renderCameraManual();
        drawCameraPreviewFrame();
    } else {
        closeCameraMenu(true);
    }
}

function adjustCameraManualRow(dir) {
    const row = CAMERA_MANUAL_ROWS[cameraManualRow];
    if (!row || row.action) return;
    if (row.toggle) {
        cameraManualDraft[row.key] = !cameraManualDraft[row.key];
    } else {
        cameraManualDraft[row.key] = clamp(
            Math.round((cameraManualDraft[row.key] + dir * row.step) * 100) / 100, row.min, row.max);
    }
    cameraJustSaved = false;
    setPreviewCamera('manual', cameraManualDraft);
    renderCameraManual();
    drawCameraPreviewFrame();
}

function runCameraManualAction(key) {
    if (key === '__save') {
        cameraMyParams = { ...cameraManualDraft };
        saveCameraStore();
        cameraJustSaved = true;
        setPreviewCamera('minha', cameraManualDraft);
        if (cameraNoteEl) cameraNoteEl.textContent = 'MINHA CÂMERA SALVA ✓ — Enter confirma o uso dela.';
    } else if (key === '__restore') {
        cameraManualDraft = { ...CAMERA_CLASSIC_PARAMS };
        setPreviewCamera('manual', cameraManualDraft);
        if (cameraNoteEl) cameraNoteEl.textContent = 'Padrão restaurado na prévia — Enter confirma.';
    }
    renderCameraManual();
    drawCameraPreviewFrame();
}

// Redesenha a cena congelada com a câmera em prévia (sem avançar o jogo:
// sem update de bola/jogadores/relógio, sem HUD que decrementa timers).
function drawCameraPreviewFrame() {
    if (!allPlayers || allPlayers.length === 0 || !myTeamData) return;
    const state = matchStateBeforePause || matchState;
    updateMatchView(true); // zoom encaixa na hora na prévia
    if (state === 'PLAYING') updateCamera(ball.x, ball.y, 0.22, true);
    else updateCamera(FIELD_MID_X, FIELD_MID_Y - 20, 0.22);
    ctx.save();
    setView(0, 0, matchViewZoom);
    drawStadiumGround(Date.now() / 1000);
    drawActorsSorted(true);
    ball.draw(ctx);
    drawStadiumOverlay(Date.now() / 1000);
    ctx.restore();
}

function cameraPreviewLoop() {
    if (!cameraMenuOpen) { cameraPreviewRaf = null; return; }
    drawCameraPreviewFrame();
    cameraPreviewRaf = requestAnimationFrame(cameraPreviewLoop);
}

function openCameraMenu() {
    if (matchState !== 'PAUSED' || cameraMenuOpen) return;
    cameraMenuOpen = true;
    cameraMenuMode = 'list';
    const items = cameraMenuItems();
    const idx = items.findIndex(it => it.id === cameraSelectedId);
    cameraMenuIndex = idx >= 0 ? idx : 0;
    if (cameraPanelEl) cameraPanelEl.style.display = 'flex';
    if (pauseOverlayEl) pauseOverlayEl.style.display = 'none'; // prévia livre na tela
    selectCameraItem(cameraMenuIndex);
    if (cameraPreviewRaf == null) cameraPreviewRaf = requestAnimationFrame(cameraPreviewLoop);
}

// confirm=true confirma a prévia; false cancela e volta à câmera anterior.
function closeCameraMenu(confirm) {
    if (!cameraMenuOpen) return;
    cameraMenuOpen = false;
    if (cameraPreviewRaf != null) { cancelAnimationFrame(cameraPreviewRaf); cameraPreviewRaf = null; }
    if (confirm) {
        if (cameraMenuMode === 'manual' && activeCameraId === 'manual') {
            cameraManualParams = { ...cameraManualDraft };
        }
        confirmActiveCamera();
    } else {
        cancelPreviewCamera();
    }
    cameraMenuMode = 'list';
    cameraJustSaved = false;
    if (cameraPanelEl) cameraPanelEl.style.display = 'none';
    if (pauseOverlayEl && matchState === 'PAUSED') pauseOverlayEl.style.display = 'flex';
    refreshCameraButtonLabel();
    updateMatchView(true);
    drawCameraPreviewFrame(); // canvas já mostra o enquadramento final
}

if (btnPauseCameraEl) btnPauseCameraEl.addEventListener('click', openCameraMenu);
const btnCameraConfirmEl = document.getElementById('btn-camera-confirm');
if (btnCameraConfirmEl) btnCameraConfirmEl.addEventListener('click', () => {
    if (cameraMenuMode === 'list' && cameraMenuItems()[cameraMenuIndex].id === 'manual') activateCameraItem();
    else closeCameraMenu(true);
});
const btnCameraCancelEl = document.getElementById('btn-camera-cancel');
if (btnCameraCancelEl) btnCameraCancelEl.addEventListener('click', () => closeCameraMenu(false));

window.addEventListener('keydown', (e) => {
    if (!cameraMenuOpen) return;
    const handled = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', 'KeyP', 'Space'];
    if (handled.indexOf(e.code) === -1) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.code === 'Escape' || e.code === 'KeyP') { closeCameraMenu(false); return; }
    if (cameraMenuMode === 'list') {
        if (e.code === 'ArrowDown' || e.code === 'ArrowRight') selectCameraItem(cameraMenuIndex + 1);
        else if (e.code === 'ArrowUp' || e.code === 'ArrowLeft') selectCameraItem(cameraMenuIndex - 1);
        else if (e.code === 'Enter' || e.code === 'Space') activateCameraItem();
    } else {
        if (e.code === 'ArrowDown') {
            cameraManualRow = (cameraManualRow + 1) % CAMERA_MANUAL_ROWS.length;
            renderCameraManual();
        } else if (e.code === 'ArrowUp') {
            cameraManualRow = (cameraManualRow - 1 + CAMERA_MANUAL_ROWS.length) % CAMERA_MANUAL_ROWS.length;
            renderCameraManual();
        } else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
            const row = CAMERA_MANUAL_ROWS[cameraManualRow];
            if (row.action) runCameraManualAction(row.key);
            else adjustCameraManualRow(e.code === 'ArrowRight' ? 1 : -1);
        } else if (e.code === 'Enter' || e.code === 'Space') {
            const row = CAMERA_MANUAL_ROWS[cameraManualRow];
            if (row.key === '__save' && cameraJustSaved) closeCameraMenu(true);
            else if (row.action) runCameraManualAction(row.key);
            else closeCameraMenu(true);
        }
    }
}, true);

refreshCameraButtonLabel();
