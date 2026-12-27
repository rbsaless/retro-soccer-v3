// Este arquivo contém a lógica principal do jogo, incluindo o loop de atualização e renderização, gerenciamento de estados da partida, entrada do jogador e configuração inicial.
// Detalhando TUDO QUE ELE FAZ, basicamente ele define o canvas, configura o campo, gerencia o estado do jogo (menu, seleção de time, partida em andamento), lida com a entrada do teclado, atualiza a câmera, desenha o público e o estádio, e configura os jogadores em campo. Ele também gerencia a música de fundo e as estatísticas da partida.
const canvas = document.getElementById('pitchCanvas');
const ctx = canvas.getContext('2d');

// ======================================================
// MUNDO / CAMPO
// ======================================================
// Campo em proporção oficial 105 x 68 m. A escala subiu de 32 para
// 37,76 unidades do jogo por metro (+18% em cada eixo: o campo jogável
// foi de 3360 x 2176 para 3965 x 2568 unidades), para dar mais espaço de
// construção, pontas e cruzamentos sem apertar as marcações. Todas as
// marcações derivam da mesma escala, na razão do campo real: grande área
// 16,5 x 40,32 m; pequena área 5,5 x 18,32 m; pênalti a 11 m; círculo
// central e arco com raio de 9,15 m; gol com 7,32 m de largura.
const FIELD_UNITS_PER_METER = 37.76;
const WORLD_W = 4825, WORLD_H = 3288;
const FIELD_LEFT = 165, FIELD_RIGHT = 4130, FIELD_TOP = 140, FIELD_BOTTOM = 2708;

const FIELD_W = FIELD_RIGHT - FIELD_LEFT, FIELD_H = FIELD_BOTTOM - FIELD_TOP; // 3965 x 2568
const FIELD_MID_X = FIELD_LEFT + FIELD_W / 2, FIELD_MID_Y = FIELD_TOP + FIELD_H / 2;

const GOAL_HALF = 3.66 * FIELD_UNITS_PER_METER;   // 138 — 7,32 m no total
const GOAL_TOP = FIELD_MID_Y - GOAL_HALF, GOAL_BOTTOM = FIELD_MID_Y + GOAL_HALF;
const GOAL_CROSSBAR_Z = 57;         // altura jogável do travessão (escala visual do sprite)

const CENTER_CIRCLE_RADIUS = 9.15 * FIELD_UNITS_PER_METER;  // 346
const PENALTY_BOX_DEPTH = 16.5 * FIELD_UNITS_PER_METER;     // 623 — grande área
const PENALTY_BOX_HALF_H = 20.16 * FIELD_UNITS_PER_METER;   // 761
const GOAL_BOX_DEPTH = 5.5 * FIELD_UNITS_PER_METER;          // 208 — pequena área
const GOAL_BOX_HALF_H = 9.16 * FIELD_UNITS_PER_METER;       // 346
const PENALTY_SPOT_DIST = 11 * FIELD_UNITS_PER_METER;       // 415 — marca do pênalti
const CORNER_ARC_RADIUS = FIELD_UNITS_PER_METER;            // 38 — 1 m
const GOAL_NET_DEPTH = 64;          // profundidade visual da rede do gol
const fx = (p) => FIELD_LEFT + p * FIELD_W;
const fy = (p) => FIELD_TOP + p * FIELD_H;
const persp = (y) => 0.78 + 0.34 * clamp((y - FIELD_TOP) / FIELD_H, 0, 1);

const camera = { x: FIELD_MID_X, y: FIELD_MID_Y };

// ======================================================
// SISTEMA DE CÂMERAS (pausa > CÂMERA)
// ======================================================
// A projeção continua sendo uma transformação afim do plano do gramado,
// mas agora a matriz é gerada a partir de parâmetros (altura, ângulo,
// direção) em vez de constantes fixas. Presets e configuração manual usam
// o MESMO motor. Os valores da Clássica 96 reproduzem a matriz antiga
// (CAM_AX 1.035 / CAM_AY 0.345 / CAM_BX -0.313 / CAM_BY 0.534), então o
// visual padrão não muda. Jogadores/juiz/bola continuam desenhados em pé,
// em coordenadas de tela; só a posição é projetada.
// Parâmetros (unidades da tela MANUAL): height 0-100 (baixa->alta),
// zoom 35-180 (%), angle -90..35 graus (vertical->lateral->diagonal),
// inverted (vista do outro lado), focus -100..100 (atrasada->adiantada),
// smooth 0-100 (segue dura->desliza), dyn/dynAmt zoom dinâmico.
const CAMERA_CLASSIC_PARAMS = { height: 45, zoom: 100, angle: 18.43, inverted: false, focus: 0, smooth: 60, dyn: false, dynAmt: 50 };
const CAMERA_PRESETS = [
    { id: 'classica', name: 'CLÁSSICA 96', desc: 'Diagonal estilo Futebol 96 (padrão)', params: { height: 45, zoom: 100, angle: 18.43, inverted: false, focus: 0, smooth: 60, dyn: false, dynAmt: 50 } },
    { id: 'tv', name: 'TV', desc: 'Lateral de transmissão, mais reta e baixa', params: { height: 30, zoom: 102, angle: 0, inverted: false, focus: 15, smooth: 65, dyn: false, dynAmt: 50 } },
    { id: 'tatica', name: 'TÁTICA', desc: 'Bem alta, quase de cima: formações e espaços', params: { height: 100, zoom: 46, angle: 0, inverted: false, focus: 0, smooth: 50, dyn: false, dynAmt: 50 } },
    { id: 'perto', name: 'PERTO', desc: 'Zoom maior, jogadores grandes, menos campo', params: { height: 38, zoom: 145, angle: 18.43, inverted: false, focus: 25, smooth: 55, dyn: false, dynAmt: 50 } },
    { id: 'estadio', name: 'ESTÁDIO', desc: 'Zoom aberto: muito campo e torcida', params: { height: 50, zoom: 52, angle: 18.43, inverted: false, focus: 0, smooth: 60, dyn: false, dynAmt: 50 } },
    { id: 'invertida', name: 'DIAGONAL INVERTIDA', desc: 'A clássica vista do outro lado do estádio', params: { height: 45, zoom: 100, angle: 18.43, inverted: true, focus: 0, smooth: 60, dyn: false, dynAmt: 50 } },
    { id: 'vertical', name: 'VERTICAL', desc: 'Atrás do gol, atacando para cima da tela', params: { height: 54, zoom: 56, angle: -90, inverted: false, focus: 30, smooth: 65, dyn: false, dynAmt: 50 } },
    { id: 'dinamica', name: 'DINÂMICA', desc: 'Aproxima perto da área, afasta no meio-campo', params: { height: 45, zoom: 95, angle: 18.43, inverted: false, focus: 20, smooth: 70, dyn: true, dynAmt: 100 } },
];
function sanitizeCameraParams(p) {
    const d = CAMERA_CLASSIC_PARAMS;
    p = (p && typeof p === 'object') ? p : {};
    const num = (v, fb, mn, mx) => {
        const n = Number(v);
        return isFinite(n) ? Math.max(mn, Math.min(mx, n)) : fb;
    };
    return {
        height: num(p.height, d.height, 0, 100),
        zoom: num(p.zoom, d.zoom, 35, 180),
        angle: num(p.angle, d.angle, -90, 35),
        inverted: !!p.inverted,
        focus: num(p.focus, d.focus, -100, 100),
        smooth: num(p.smooth, d.smooth, 0, 100),
        dyn: !!p.dyn,
        dynAmt: num(p.dynAmt, d.dynAmt, 0, 100),
    };
}
const CAMERA_STORE_KEY = 'retroSoccerCamera';
let cameraSelectedId = 'classica';       // câmera confirmada (persistida)
let cameraManualParams = { ...CAMERA_CLASSIC_PARAMS };
let cameraMyParams = null;               // "Minha Câmera" salva (ou null)
try {
    const savedCam = JSON.parse(localStorage.getItem(CAMERA_STORE_KEY) || '{}');
    if (savedCam.manual) cameraManualParams = sanitizeCameraParams(savedCam.manual);
    if (savedCam.minha) cameraMyParams = sanitizeCameraParams(savedCam.minha);
    const ids = CAMERA_PRESETS.map(c => c.id).concat(['manual', 'minha']);
    if (ids.indexOf(savedCam.selectedId) !== -1 && (savedCam.selectedId !== 'minha' || cameraMyParams)) {
        cameraSelectedId = savedCam.selectedId;
    }
} catch (e) { /* localStorage indisponível: fica na Clássica */ }
function saveCameraStore() {
    try {
        localStorage.setItem(CAMERA_STORE_KEY, JSON.stringify({
            selectedId: cameraSelectedId, manual: cameraManualParams, minha: cameraMyParams,
        }));
    } catch (e) {}
}
function cameraParamsForId(id) {
    if (id === 'manual') return { ...cameraManualParams };
    if (id === 'minha' && cameraMyParams) return { ...cameraMyParams };
    const preset = CAMERA_PRESETS.find(c => c.id === id) || CAMERA_PRESETS[0];
    return { ...preset.params };
}
// Câmera ativa agora (pode ser uma prévia ainda não confirmada no menu).
let activeCameraId = cameraSelectedId;
let activeCameraParams = cameraParamsForId(activeCameraId);
let CAM_AX = 1.035, CAM_AY = 0.345, CAM_BX = -0.313, CAM_BY = 0.534;
// Verticalidade da vista (0 = lateral/diagonal, 1 = atrás do gol) e força
// da perspectiva em trapézio. Só ligam perto do ângulo vertical: Clássica,
// TV e Tática continuam com a projeção afim de sempre (CAM_PERSP = 0).
let CAM_VERTICALITY = 0;
let CAM_PERSP = 0;
function effectiveCameraParams() {
    // O trailer de abertura sempre usa o enquadramento clássico.
    try { if (matchState === 'TRAILER') return CAMERA_CLASSIC_PARAMS; } catch (e) {}
    if (activeCameraId === 'vertical') {
        // Atacar para CIMA da tela: se o time 1 ataca para -x nesta etapa,
        // gira 180° em relação ao preset (vale também no 2º tempo).
        let attackUp = -90;
        try { attackUp = (teamDefendingLeft === 1) ? -90 : 90; } catch (e) {}
        return { ...activeCameraParams, angle: attackUp, inverted: false };
    }
    return activeCameraParams;
}
function isClassicCameraParams(p) {
    const c = CAMERA_CLASSIC_PARAMS;
    return Math.abs(p.height - c.height) < 0.01 && Math.abs(p.angle - c.angle) < 0.01 &&
        !p.inverted && Math.abs(p.zoom - c.zoom) < 0.01;
}
function refreshCameraMatrix() {
    const p = effectiveCameraParams();
    const h = p.height / 100;
    const phiDeg = p.angle + (p.inverted ? 180 : 0);
    const phi = phiDeg * Math.PI / 180;
    // Verticalidade e trapézio atrás do gol: o fundo (v negativo, longe)
    // estreita e a frente (v positivo, perto) abre, como uma câmera real.
    // A força cresce com a verticalidade e cai com a altura (vista de
    // cima quase não tem trapézio). Clássica/TV/Tática: exatamente zero.
    CAM_VERTICALITY = clamp((Math.abs(Math.sin(phi)) - 0.45) / 0.55, 0, 1);
    CAM_PERSP = 0.00026 * Math.pow(CAM_VERTICALITY, 1.4) * (1 - 0.75 * h);
    let lenScale = 1.18 - 0.1976 * h;        // eixo do comprimento
    let widScale = 0.32 + 0.664 * h;         // eixo da largura (altura comprime)
    // As escalas acima nasceram para a vista lateral/diagonal, onde o
    // comprimento é o eixo horizontal cheio e a largura é a profundidade
    // comprimida. Atrás do gol os papéis trocam: manter as escalas presas
    // ao mundo esticava o comprimento e espremia a largura (círculo
    // central alto e estreito, área deformada). Perto da vertical, as
    // duas escalas convergem para a média e as marcações voltam a ter
    // proporção de campo de verdade, com o trapézio cuidando da
    // perspectiva. Clássica/TV/Tática têm verticalidade zero: intactas.
    if (CAM_VERTICALITY > 0) {
        const iso = (lenScale + widScale) / 2;
        const blend = CAM_VERTICALITY * CAM_VERTICALITY * 0.85;
        lenScale = lerp(lenScale, iso, blend);
        widScale = lerp(widScale, iso, blend);
    }
    // Inclinação artística do eixo da largura: cheia SÓ na diagonal
    // clássica e zerando ao afastar dela. Antes havia um piso de 35% que
    // deixava ~5° de inclinação residual na Vertical (linhas da área
    // tortas) e ~7° na TV; sem o piso, lateral/vertical ficam ortogonais
    // e a Clássica/Tática não mudam (na Tática a base já é zero).
    let dAng = Math.abs(((phiDeg - 18.43) % 180 + 180) % 180);
    if (dAng > 90) dAng = 180 - dAng;
    const skew = Math.max(0, 24 - 26.667 * h) * Math.exp(-Math.pow(dAng / 14, 2));
    const psi = (phiDeg + 90 + skew) * Math.PI / 180;
    CAM_AX = lenScale * Math.cos(phi); CAM_AY = lenScale * Math.sin(phi);
    CAM_BX = widScale * Math.cos(psi); CAM_BY = widScale * Math.sin(psi);
}
function setPreviewCamera(id, params) {
    activeCameraId = id;
    activeCameraParams = sanitizeCameraParams(params || cameraParamsForId(id));
    refreshCameraMatrix();
}
function confirmActiveCamera() {
    cameraSelectedId = activeCameraId;
    if (activeCameraId === 'manual') cameraManualParams = { ...activeCameraParams };
    saveCameraStore();
    refreshCameraMatrix();
}
function cancelPreviewCamera() {
    activeCameraId = cameraSelectedId;
    activeCameraParams = cameraParamsForId(activeCameraId);
    refreshCameraMatrix();
}
function cameraZoomFactor() { return effectiveCameraParams().zoom / 100; }
// Vetor de tela (setas) -> vetor do mundo, para os controles acompanharem
// a tela em qualquer câmera (cima = sobe na tela, também na Vertical e
// nas invertidas). Vale para movimento, mira de passe e de reinícios.
function screenInputToWorld(ix, iy) {
    refreshCameraMatrix();
    const det = CAM_AX * CAM_BY - CAM_AY * CAM_BX;
    if (!det) return { x: ix, y: iy };
    const wx = (CAM_BY * ix - CAM_BX * iy) / det;
    const wy = (-CAM_AY * ix + CAM_AX * iy) / det;
    const len = Math.hypot(wx, wy) || 1;
    return { x: wx / len, y: wy / len };
}
// Escala de perspectiva do sprite: na Clássica é a de sempre (por y do
// mundo); nas outras câmeras segue a profundidade na tela (perto = maior).
function perspAt(x, y) {
    if (isClassicCameraParams(effectiveCameraParams())) return persp(y);
    const range = (Math.abs(CAM_AY) * FIELD_W + Math.abs(CAM_BY) * FIELD_H) / 2 || 1;
    const t = clamp(0.5 + depthOf(x, y) / (2 * range), 0, 1);
    // Atrás do gol a diferença longe/perto é maior: quem está no fundo
    // encolhe e quem vem para a câmera cresce, junto com o trapézio.
    const base = 0.78 + 0.34 * t;
    const vertical = 0.70 + 0.52 * t;
    return lerp(base, vertical, CAM_VERTICALITY * CAM_VERTICALITY);
}
// Direção do corpo projetada na tela (escolhe frente/costas/lado do sprite).
function facingScreenVector(fx, fy) {
    const svx = fx * CAM_AX + fy * CAM_BX;
    const svy = fx * CAM_AY + fy * CAM_BY;
    if (isClassicCameraParams(effectiveCameraParams())) return { x: svx, y: svy };
    const len = Math.hypot(svx, svy) || 1;
    return { x: svx / len, y: svy / len };
}
refreshCameraMatrix();

function updateCamera(targetX, targetY, ease, applyFocus) {
    refreshCameraMatrix();
    const p = effectiveCameraParams();
    if (applyFocus && p.focus) {
        // Foco adiantado/atrasado em relação ao ataque de quem tem a bola.
        let attackDir = 1;
        try {
            if (typeof ball !== 'undefined' && ball.owner) attackDir = ball.owner.attackDir;
            else if (typeof globalPossession !== 'undefined' && globalPossession === 2) attackDir = (teamDefendingLeft === 2) ? 1 : -1;
            else attackDir = (teamDefendingLeft === 1) ? 1 : -1;
        } catch (e) {}
        targetX += attackDir * (p.focus / 100) * 300;
    }
    // Suavidade: 60 reproduz o deslize de sempre; 0 segue duro, 100 desliza.
    const easeEff = clamp(ease * (1.6 - p.smooth / 100), 0.008, 0.4);
    camera.x = lerp(camera.x, targetX, easeEff);
    camera.y = lerp(camera.y, targetY, easeEff);
    // Limite do centro: no zoom de sempre a câmera chega perto das linhas
    // (o entorno aparece atrás do gol, como no Futebol 96); com zoom
    // aberto (Estádio/Tática) o limite aperta para não mostrar vazio
    // demais fora do estádio.
    const zf = p.zoom / 100;
    const insetX = Math.min(760, 120 + Math.max(0, 0.85 - zf) * 1500);
    let insetY = Math.min(560, 120 + Math.max(0, 0.85 - zf) * 1100);
    // Na Vertical o eixo y do mundo é a LARGURA da tela: sem apertar o
    // limite, a câmera encostava numa lateral e uma arquibancada sumia
    // enquanto a outra dominava a borda. O limite mais fechado mantém o
    // campo centrado com torcida dos dois lados (zoom manual alto afrouxa).
    if (CAM_VERTICALITY > 0) {
        const verticalInsetY = clamp(560 - zf * 180, 180, 460);
        insetY = lerp(insetY, Math.max(insetY, verticalInsetY),
            CAM_VERTICALITY * CAM_VERTICALITY);
    }
    camera.x = clamp(camera.x, FIELD_LEFT + insetX, FIELD_RIGHT - insetX);
    camera.y = clamp(camera.y, FIELD_TOP + insetY, FIELD_BOTTOM - insetY);
}

let viewShakeX = 0, viewShakeY = 0, viewZoom = 1;
let matchViewZoom = 0.62;      // zoom suave da câmera da partida
let matchSpriteScale = 0.92;   // jogadores/bola/gol não encolhem junto com o campo
function actorViewScale() { return Math.max(viewZoom, matchSpriteScale || 0); }
function updateMatchView(snap) {
    const p = effectiveCameraParams();
    const state = (matchState === 'PAUSED' && matchStateBeforePause) ? matchStateBeforePause : matchState;
    let targetZoom = 0.62;
    let targetSprite = 0.92;
    if (state.startsWith('INTRO_')) {
        targetZoom = 0.55;
        targetSprite = state === 'INTRO_DISPERSE' ? 0.92 : 0.80;
    } else if (state === 'PENALTIES') {
        targetZoom = 0.88;
        targetSprite = 0.96;
    } else if (state === 'PLAYING') {
        const edge = clamp(Math.max(
            Math.abs(ball.x - FIELD_MID_X) / (FIELD_W / 2),
            Math.abs(ball.y - FIELD_MID_Y) / (FIELD_H / 2)), 0, 1);
        targetZoom = 0.62 + edge * 0.10; // campo maior na tela; fecha um pouco nas bordas/gols
    } else if (state === 'HALFTIME' || state === 'FULLTIME') {
        targetZoom = 0.68;
        targetSprite = 0.88;
    }
    // Zoom da câmera escolhida + zoom dinâmico (aproxima perto da área,
    // afasta no meio-campo e em contra-ataque rápido).
    let dynMult = 1;
    if (p.dyn && state === 'PLAYING' && typeof ball !== 'undefined') {
        const nearGoal = clamp(Math.abs(ball.x - FIELD_MID_X) / (FIELD_W / 2), 0, 1);
        const ballSpeed = clamp(Math.hypot(ball.vx || 0, ball.vy || 0) / 18, 0, 1);
        dynMult = clamp(1 + (p.dynAmt / 100) * ((nearGoal - 0.5) * 0.95 - ballSpeed * 0.14), 0.5, 1.6);
    }
    const zf = p.zoom / 100;
    // Campo 18% maior: o zoom recua 13% para o enquadramento continuar o
    // mesmo em todas as câmeras; o sprite recua só 5%, então o jogador
    // não fica minúsculo e sobra mais campo visível ao redor dele.
    targetZoom = clamp(targetZoom * zf * dynMult * 0.87, 0.16, 1.3);
    targetSprite = clamp(targetSprite * Math.pow(zf, 0.65) * Math.sqrt(dynMult) * 0.95, 0.32, 1.4);
    // Atrás do gol, a largura do campo + arquibancadas precisa caber na
    // tela: com o zoom pensado para a diagonal, o campo estourava dos
    // dois lados e sobrava uma fatia estreita do comprimento. A
    // compensação recua só o necessário (no máximo 42%, para o zoom
    // manual alto continuar mandando) e vale p/ preset e manual -90°.
    refreshCameraMatrix();
    if (CAM_VERTICALITY > 0.5) {
        const stadiumScreenW = (FIELD_H + 660) * Math.abs(CAM_BX) * targetZoom;
        if (stadiumScreenW > 860) {
            const fitMult = Math.max(0.58, 860 / stadiumScreenW);
            targetZoom *= fitMult;
            targetSprite *= Math.pow(fitMult, 0.65);
        }
    }
    if (snap) {
        matchViewZoom = targetZoom;
        matchSpriteScale = targetSprite;
    } else {
        matchViewZoom = lerp(matchViewZoom, targetZoom, 0.045);
        matchSpriteScale = lerp(matchSpriteScale, targetSprite, 0.06);
    }
}
function setView(shakeX, shakeY, zoom) {
    refreshCameraMatrix();
    viewShakeX = shakeX || 0; viewShakeY = shakeY || 0; viewZoom = zoom || 1;
}
// Fator do trapézio atrás do gol: v é a profundidade projetada antes do
// zoom (negativo = fundo longe, positivo = frente perto da câmera).
// s = 1/(1 - k*v) estreita o fundo e abre a frente. Com CAM_PERSP = 0
// (Clássica/TV/Tática) s é exatamente 1 e nada muda.
function groundWarpScale(v) {
    return CAM_PERSP ? 1 / (1 - CAM_PERSP * v) : 1;
}
// Ponto do campo -> ponto da tela (câmera centrada no meio da tela).
function worldToScreen(x, y) {
    const dx = x - camera.x, dy = y - camera.y;
    const u = dx * CAM_AX + dy * CAM_BX;
    const v = dx * CAM_AY + dy * CAM_BY;
    const s = groundWarpScale(v);
    return {
        x: canvas.width / 2 + u * s * viewZoom + viewShakeX,
        y: canvas.height / 2 + v * s * viewZoom + viewShakeY
    };
}
// Inversa do trapézio: deslocamento de tela (antes do zoom) -> (u, v)
// do plano projetado. Usada p/ achar a região visível da textura.
function screenOffsetToGround(U, V) {
    if (!CAM_PERSP) return { u: U, v: V };
    const s = 1 + CAM_PERSP * V;
    return { u: U / s, v: V / s };
}
// Profundidade na tela (maior = mais perto da câmera = desenha depois).
function depthOf(x, y) {
    return (x - camera.x) * CAM_AY + (y - camera.y) * CAM_BY;
}
// Aplica a projeção ao contexto: tudo que for desenhado em coordenadas do
// mundo (gramado, linhas, torcida, linhas do VAR) sai no ângulo da câmera.
function applyGroundTransform() {
    ctx.setTransform(
        CAM_AX * viewZoom, CAM_AY * viewZoom,
        CAM_BX * viewZoom, CAM_BY * viewZoom,
        canvas.width / 2 - (camera.x * CAM_AX + camera.y * CAM_BX) * viewZoom + viewShakeX,
        canvas.height / 2 - (camera.x * CAM_AY + camera.y * CAM_BY) * viewZoom + viewShakeY
    );
}
// Transformada afim local da projeção com trapézio num ponto do campo
// (Jacobiano exato de worldToScreen). Desenhar a textura do estádio em
// faixas finas, cada uma com a sua transformada local, reproduz a
// perspectiva suave sem deformar linhas/placas/torcida da textura.
function applyGroundTransformAt(wx, wy) {
    const dx = wx - camera.x, dy = wy - camera.y;
    const u = dx * CAM_AX + dy * CAM_BX;
    const v = dx * CAM_AY + dy * CAM_BY;
    const s = groundWarpScale(v);
    const k = CAM_PERSP;
    const a = viewZoom * (s * CAM_AX + u * k * s * s * CAM_AY);
    const b = viewZoom * (s * s * CAM_AY);
    const c = viewZoom * (s * CAM_BX + u * k * s * s * CAM_BY);
    const d = viewZoom * (s * s * CAM_BY);
    const sp = worldToScreen(wx, wy);
    ctx.setTransform(a, b, c, d, sp.x - a * wx - c * wy, sp.y - b * wx - d * wy);
}
function resetTransform() { ctx.setTransform(1, 0, 0, 1, 0, 0); }
// Fundo fora do campo projetado (entorno de terra/arquibancada do Futebol 96).
function drawSurround() {
    resetTransform();
    const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
    g.addColorStop(0, '#173d24');
    g.addColorStop(1, '#0d2a18');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
}
// Desenha jogadores (+ juiz, se pedido) e os dois gols ordenados pela
// profundidade projetada, para quem está na frente cobrir quem está atrás
// e a rede do gol ficar por cima de quem está dentro dele (dá pra ver o
// goleiro através da rede, como no Futebol 96).
function drawActorsSorted(includeReferee) {
    const entries = allPlayers.map(p => ({ depth: depthOf(p.x, p.y), draw: () => p.draw(ctx) }));
    if (includeReferee) entries.push({ depth: depthOf(referee.x, referee.y), draw: () => drawReferee() });
    [FIELD_LEFT, FIELD_RIGHT].forEach((gx, side) => {
        entries.push({ depth: depthOf(gx, FIELD_MID_Y), draw: () => drawGoal96(gx, side) });
    });
    entries.sort((a, b) => a.depth - b.depth);
    entries.forEach(e => e.draw());
}

let myTeamData = null;
let oppTeamData = null;
let myTeamId = null;
let oppTeamId = null;
let teamDefendingLeft = 1; // qual time (1 ou 2) está defendendo o lado ESQUERDO do campo nesta etapa
let kickoffTeam = 1;       // qual time começa com a bola no próximo pontapé inicial (definido pelo cara-ou-coroa)

// ======================================================
// ESTADO DA PARTIDA
// ======================================================
let matchState = 'MENU';
// Configurações do menu (persistidas no navegador): duração de cada tempo,
// som ligado/desligado e dificuldade escolhida. HALF_DURATION continua sendo
// o nome usado pelo resto do jogo, mas agora é variável.
const GAME_SETTINGS = (() => {
    const fallback = { halfDuration: 120, sound: true, difficulty: 'MEDIO', drawMode: 'DRAW', extraDuration: 60 };
    try { return Object.assign({}, fallback, JSON.parse(localStorage.getItem('retroSoccerSettings') || '{}')); }
    catch (e) { return fallback; }
})();
function saveGameSettings() {
    try { localStorage.setItem('retroSoccerSettings', JSON.stringify(GAME_SETTINGS)); } catch (e) {}
}
let HALF_DURATION = [60, 120, 180, 300].includes(GAME_SETTINGS.halfDuration) ? GAME_SETTINGS.halfDuration : 120;
let matchTimer = 0;
let currentHalf = 1;
let introTimer = 0;
let screenShake = 0;
let celebrationTeamId = null;

let stats = { possession1: 0, possession2: 0, possessionNeutral: 0, shots1: 0, shots2: 0, throwIns1: 0, throwIns2: 0, corners1: 0, corners2: 0, goalKicks1: 0, goalKicks2: 0, crosses1: 0, crosses2: 0, headers1: 0, headers2: 0, savesFront: 0, savesSide: 0, savesOver: 0, savesCatch: 0, savesPunch: 0 };

const audioManager = new AudioManager();
window.audioManager = audioManager;

function playMenuMusic() {
    audioManager.playMenu();
}

function playWorldCupMusic() {
    audioManager.playWorldCup();
}

function playBrasileiraoMusic() {
    audioManager.playBrasileirao();
}

function playMatchMusic() {
    audioManager.playMatch();
}

// Autoplay: o WebAudio só nasce/retoma depois de gesto do usuário.
document.body.addEventListener('click', () => {
    if (typeof audioManager.unlock === 'function') audioManager.unlock();
    if (matchState === 'MENU') playMenuMusic();
});
window.addEventListener('keydown', () => {
    if (typeof audioManager.unlock === 'function') audioManager.unlock();
});

window.addEventListener('keydown', (e) => {
    const key = e.key ? e.key.toLowerCase() : '';
    const isNextMenuTrack = key === 'ç' || e.code === 'Semicolon' || e.code === 'KeyC';
    const isPreviousMenuTrack = key === 'l' || e.code === 'KeyL';

    if (isNextMenuTrack) {
        e.preventDefault();
        if (audioManager && typeof audioManager.nextMenuTrack === 'function') {
            audioManager.nextMenuTrack();
        }
    }

    if (isPreviousMenuTrack) {
        e.preventDefault();
        if (audioManager && typeof audioManager.previousMenuTrack === 'function') {
            audioManager.previousMenuTrack();
        }
    }
});

// ======================================================
// MENUS, DIFICULDADE E FORMAÇÃO TÁTICA
// ======================================================
let gameMode = 'PVC'; // 'PVC' jogando · 'COACH' treinador (CPU controla) · 'CVC' assistir
let gameSpeed = 1;

let currentDifficulty = 'MEDIO'; // validado logo abaixo, depois da tabela de níveis
let pendingModeForDiff = null;
let playerFormation = '4-4-2';

// Dificuldade = INTELIGÊNCIA da CPU, não velocidade. A velocidade quase não
// muda entre níveis (0,97x a 1,03x); o que escala é: tempo de reação/decisão,
// qualidade das escolhas (ruído de decisão), posicionamento de apoio e de
// cobertura, marcação homem a homem (alcance e firmeza), segundo homem na
// pressão, antecipação do passe/portador, erro de passe e de chute e leitura
// do goleiro. Ver usos em player.js (evaluateAttackOptions e Player.update).
const DIFFICULTY_LEVELS = {
    'FACIL':   { label: 'FÁCIL',        speedMod: 0.97, pressMod: 0.82, shotChance: 0.72,
                 reactionFrames: 34, decisionNoise: 0.34, supportQuality: 0.55, coverQuality: 0.45,
                 markRange: 190, markTightness: 0.35, markGap: 58, secondMan: false, secondManGap: 95,
                 anticipation: 0.15, passErrorMod: 1.9, shotErrorMod: 1.8, tackleMod: 0.72, gkReading: 0.55 },
    'MEDIO':   { label: 'MÉDIO',        speedMod: 0.99, pressMod: 0.96, shotChance: 1.0,
                 reactionFrames: 20, decisionNoise: 0.16, supportQuality: 0.82, coverQuality: 0.75,
                 markRange: 300, markTightness: 0.65, markGap: 38, secondMan: true, secondManGap: 78,
                 anticipation: 0.5, passErrorMod: 1.15, shotErrorMod: 1.1, tackleMod: 0.92, gkReading: 0.82 },
    'DIFICIL': { label: 'DIFÍCIL',      speedMod: 1.01, pressMod: 1.06, shotChance: 1.22,
                 reactionFrames: 11, decisionNoise: 0.06, supportQuality: 1.0, coverQuality: 0.95,
                 markRange: 390, markTightness: 0.85, markGap: 27, secondMan: true, secondManGap: 60,
                 anticipation: 0.85, passErrorMod: 0.72, shotErrorMod: 0.68, tackleMod: 1.08, gkReading: 1.0 },
    'SUPER':   { label: 'SUPERDIFÍCIL', speedMod: 1.03, pressMod: 1.13, shotChance: 1.38,
                 reactionFrames: 6, decisionNoise: 0.015, supportQuality: 1.12, coverQuality: 1.08,
                 markRange: 470, markTightness: 1.0, markGap: 20, secondMan: true, secondManGap: 48,
                 anticipation: 1.15, passErrorMod: 0.45, shotErrorMod: 0.42, tackleMod: 1.2, gkReading: 1.14 }
};
if (DIFFICULTY_LEVELS[GAME_SETTINGS.difficulty]) currentDifficulty = GAME_SETTINGS.difficulty;
function isHumanPlaying() { return gameMode === 'PVC' && !technicalAreaOpen; }
function cpuDifficultyFor(player) {
    return ((gameMode === 'PVC' || gameMode === 'COACH') && player && player.teamId === 2)
        ? DIFFICULTY_LEVELS[currentDifficulty]
        : DIFFICULTY_LEVELS.MEDIO;
}

const speedControls = document.getElementById('speed-controls');
document.querySelectorAll('.speed-btn').forEach(btn => {
    btn.addEventListener('click', function () {
        gameSpeed = parseInt(this.getAttribute('data-speed'), 10);
        document.querySelectorAll('.speed-btn').forEach(b => b.classList.remove('active'));
        this.classList.add('active');
    });
});

document.getElementById('btn-start').addEventListener('click', () => {
    document.getElementById('main-menu').style.display = 'none';
    document.getElementById('mode-selection').style.display = 'flex';
    matchState = 'MODE_SEL';
});

document.getElementById('btn-about').addEventListener('click', (e) => {
    e.stopPropagation();
    alert("RETRO SOCCER — WORLD EDITION\n\nControles:\nSetas = Mover/Dirigir\nS = Tocar\nD = Chutar (segure para carregar força/efeito)\nE = Correr");
});

document.getElementById('btn-mode-pvc').addEventListener('click', () => {
    gameMode = 'PVC';
    pendingModeForDiff = 'FRIENDLY';
    document.getElementById('mode-selection').style.display = 'none';
    document.getElementById('difficulty-selection').style.display = 'flex';
});

document.getElementById('btn-mode-coach').addEventListener('click', () => {
    gameMode = 'COACH';
    pendingModeForDiff = 'FRIENDLY';
    document.getElementById('mode-selection').style.display = 'none';
    document.getElementById('difficulty-selection').style.display = 'flex';
});

document.getElementById('btn-mode-back').addEventListener('click', () => {
    document.getElementById('mode-selection').style.display = 'none';
    document.getElementById('main-menu').style.display = 'flex';
    matchState = 'MENU';
    audioManager.stop();
    playMenuMusic();
});

document.getElementById('btn-mode-cvc').addEventListener('click', () => {
    gameMode = 'CVC';
    teamSelectionMode = 'FRIENDLY';
    selectionStep = 1;
    selectionTitle.innerText = "ESCOLHA O TIME 1";
    selectionTitle.style.color = "#FFEA00";
    openTeamSelection(null, { categoriesEnabled: true, categoryIndex: 0 }); // aqui monta o carrossel de seleção de time...
    // Você pode se perguntar, como sabemos EXATAMENTE qual time/seleção foi escolhida para tirarmos da segunda escolha? Bom, aqui é onde a lógica de seleção de time entra em ação. Quando o jogador escolhe o primeiro time,...
    //  ele é armazenado em `myTeamData`/`myTeamId`, e então a interface muda para permitir que o jogador escolha o segundo time. A função `openTeamSelection` é chamada novamente para montar o carrossel com os times disponíveis (excluindo o já escolhido), e a seleção do segundo time é tratada em `handleTeamChosen`, com a verificação de `selectionStep` para determinar se estamos na primeira ou segunda escolha.
    document.getElementById('mode-selection').style.display = 'none'; // aqui oculta a seleção de modo e mostra a seleção de time...
    document.getElementById('team-selection').style.display = 'flex'; // Aqui mostra a seleção de time, e o estado do jogo muda para 'TEAM_SEL', indicando que estamos na fase de seleção de time.
    matchState = 'TEAM_SEL'; // Aqui o estado do jogo muda para 'TEAM_SEL', indicando que estamos na fase de seleção de time.
});

document.getElementById('btn-diff-back').addEventListener('click', () => {
    document.getElementById('difficulty-selection').style.display = 'none';
    if (pendingModeForDiff === 'FRIENDLY') document.getElementById('mode-selection').style.display = 'flex';
    else if (pendingModeForDiff === 'WC') document.getElementById('wc-mode-selection').style.display = 'flex';
    else if (pendingModeForDiff === 'BR') document.getElementById('br-mode-selection').style.display = 'flex';
});

document.querySelectorAll('.diff-btn').forEach(btn => {
    btn.addEventListener('click', function() {
        currentDifficulty = this.getAttribute('data-diff');
        GAME_SETTINGS.difficulty = currentDifficulty; saveGameSettings(); refreshMenuSettings();
        document.getElementById('difficulty-selection').style.display = 'none';
        teamSelectionMode = pendingModeForDiff;
        selectionStep = 1;
        
        if (teamSelectionMode === 'WC') {
            selectionTitle.innerText = "ESCOLHA SUA SELEÇÃO";
            selectionTitle.style.color = "#FFEA00";
            const wcIds = Object.keys(WC_GROUPS).reduce((arr, l) => arr.concat(WC_GROUPS[l]), []);
            openTeamSelection(wcIds, { categoriesEnabled: false, leagueLabel: 'COPA DO MUNDO · 32 SELEÇÕES' });
        } else if (teamSelectionMode === 'BR') {
            selectionTitle.innerText = "ESCOLHA SEU TIME";
            selectionTitle.style.color = "#FFEA00";
            openTeamSelection(BR_TEAM_IDS, { categoriesEnabled: false, leagueLabel: 'BRASILEIRÃO SÉRIE A' });
        } else {
            selectionTitle.innerText = "ESCOLHA SEU TIME";
            selectionTitle.style.color = "#FFEA00";
            openTeamSelection(null, { categoriesEnabled: true, categoryIndex: 0 });
        }
        document.getElementById('team-selection').style.display = 'flex';
        matchState = 'TEAM_SEL';
    });
});

let selectionStep = 1;
let teamSelectionMode = 'FRIENDLY'; 
const selectionTitle = document.getElementById('selection-title');

// ======================================================
// SELEÇÃO DE TIME — CARROSSEL ESTILO "PARTIDA CLÁSSICA"
// ======================================================
// Em vez de uma grade de botões, a tela agora mostra um único card com um
// jogador (sprite pixelado) vestindo o uniforme do time. Apertando pro
// lado (setas ← → ou os botões ao lado do card) troca de time dentro da
// liga atual. Apertando pra cima (seta ↑) foca a linha da liga no topo;
// com o foco lá, ← → trocam de liga/campeonato (seta ↓ ou clique no card
// volta o foco para os times).
const TEAM_CATEGORIES = [
    { key: 'wc',  label: 'SELEÇÕES (COPA DO MUNDO)', ids: () => Object.keys(WC_GROUPS).reduce((arr, l) => arr.concat(WC_GROUPS[l]), []) },
    { key: 'bra', label: 'BRASILEIRÃO SÉRIE A',       ids: () => BR_TEAM_IDS },
    { key: 'brb', label: 'BRASILEIRÃO SÉRIE B',       ids: () => BR_SERIE_B_IDS },
    { key: 'brc', label: 'BRASILEIRÃO SÉRIE C',       ids: () => BR_SERIE_C_IDS },
    { key: 'brd', label: 'BRASILEIRÃO SÉRIE D',       ids: () => BR_SERIE_D_IDS },
    { key: 'arg', label: 'ARGENTINA',                 ids: () => ARG_TEAM_IDS }
];

const leagueSwitchEl = document.getElementById('league-switch');
const leagueNameEl = document.getElementById('league-name');
const leaguePrevBtn = document.getElementById('league-prev');
const leagueNextBtn = document.getElementById('league-next');
const teamPrevBtn = document.getElementById('team-prev');
const teamNextBtn = document.getElementById('team-next');
const teamCardNameEl = document.getElementById('team-card-name');
const teamSpriteEl = document.getElementById('team-sprite');
const teamStarsEl = document.getElementById('team-stars');
const teamCardFooterEl = document.getElementById('team-card-footer');
const statAtaEl = document.getElementById('stat-ata');
const statMeiEl = document.getElementById('stat-mei');
const statDefEl = document.getElementById('stat-def');
const btnTeamConfirm = document.getElementById('btn-team-confirm');
const btnTeamRandom = document.getElementById('btn-team-random');

let categoriesEnabled = true;  // false nos fluxos de Copa/Brasileirão (lista fixa, sem trocar de liga)
let fixedLeagueLabel = '';     // rótulo mostrado quando categoriesEnabled = false
let currentCategoryIndex = 0;
let currentIds = [];
let currentIndex = 0;
let excludedTeamId = null;     // impede escolher de novo o time já escolhido (2º time, no modo CPU vs CPU / adversário)
let leagueFocused = false;

function currentCategory() { return TEAM_CATEGORIES[currentCategoryIndex]; }

function idsForCurrentCategory() {
    const ids = categoriesEnabled ? currentCategory().ids() : currentIds;
    return excludedTeamId ? ids.filter(id => id !== excludedTeamId) : ids;
}

function teamFooterLabelFor(id) {
    if (categoriesEnabled) {
        const cat = currentCategory();
        if (cat.key === 'wc') {
            const group = Object.keys(WC_GROUPS).find(g => WC_GROUPS[g].indexOf(id) !== -1);
            return group ? `COPA DO MUNDO · GRUPO ${group}` : 'COPA DO MUNDO';
        }
        return cat.label;
    }
    return fixedLeagueLabel;
}

function teamSubStats(id, overall) {
    const a = Math.round(clamp(overall + seededRange(id + 'a', -6, 6), 40, 99));
    const m = Math.round(clamp(overall + seededRange(id + 'm', -6, 6), 40, 99));
    const d = Math.round(clamp(overall + seededRange(id + 'd', -6, 6), 40, 99));
    return { ata: a, mei: m, def: d };
}

function setLeagueUI() {
    if (categoriesEnabled) {
        leagueNameEl.textContent = currentCategory().label;
        leaguePrevBtn.disabled = false;
        leagueNextBtn.disabled = false;
    } else {
        leagueNameEl.textContent = fixedLeagueLabel;
        leaguePrevBtn.disabled = true;
        leagueNextBtn.disabled = true;
    }
}

function refreshTeamCard() {
    const ids = idsForCurrentCategory();
    if (ids.length === 0) return;
    currentIndex = ((currentIndex % ids.length) + ids.length) % ids.length;
    const id = ids[currentIndex];
    const t = teamsData[id];

    teamCardNameEl.textContent = t.name;
    teamCardNameEl.style.color = getOverallColor(t.overall);
    teamSpriteEl.innerHTML = spriteSvgForTeam(t);
    teamCardFooterEl.textContent = teamFooterLabelFor(id);

    const starCount = clamp(Math.round(t.overall / 20), 1, 5);
    teamStarsEl.innerHTML = '';
    for (let i = 0; i < 5; i++) {
        const s = document.createElement('span');
        s.textContent = '★';
        s.className = i < starCount ? 'star-on' : 'star-off';
        teamStarsEl.appendChild(s);
    }

    const sub = teamSubStats(id, t.overall);
    statAtaEl.textContent = sub.ata; statAtaEl.style.color = getOverallColor(sub.ata);
    statMeiEl.textContent = sub.mei; statMeiEl.style.color = getOverallColor(sub.mei);
    statDefEl.textContent = sub.def; statDefEl.style.color = getOverallColor(sub.def);
}

function stepTeam(dir) {
    const ids = idsForCurrentCategory();
    if (ids.length === 0) return;
    currentIndex = ((currentIndex + dir) % ids.length + ids.length) % ids.length;
    refreshTeamCard();
}

function stepLeague(dir) {
    if (!categoriesEnabled) return;
    currentCategoryIndex = ((currentCategoryIndex + dir) % TEAM_CATEGORIES.length + TEAM_CATEGORIES.length) % TEAM_CATEGORIES.length;
    currentIndex = 0;
    setLeagueUI();
    refreshTeamCard();
}

function setLeagueFocused(focused) {
    leagueFocused = focused && categoriesEnabled;
    if (leagueSwitchEl) leagueSwitchEl.classList.toggle('focused', leagueFocused);
}

// ids: lista fixa de ids (usada quando categoriesEnabled = false); ignorada quando categoriesEnabled = true
function openTeamSelection(ids, opts) {
    opts = opts || {};
    categoriesEnabled = !!opts.categoriesEnabled;
    fixedLeagueLabel = opts.leagueLabel || '';
    currentIds = ids || [];
    excludedTeamId = opts.excludeId || null;
    currentCategoryIndex = opts.categoryIndex != null ? opts.categoryIndex : 0;
    currentIndex = 0;
    setLeagueFocused(false);
    setLeagueUI();
    refreshTeamCard();
}

leaguePrevBtn.addEventListener('click', () => stepLeague(-1));
leagueNextBtn.addEventListener('click', () => stepLeague(1));
teamPrevBtn.addEventListener('click', () => stepTeam(-1));
teamNextBtn.addEventListener('click', () => stepTeam(1));

btnTeamRandom.addEventListener('click', () => {
    if (categoriesEnabled) currentCategoryIndex = Math.floor(Math.random() * TEAM_CATEGORIES.length);
    const ids = idsForCurrentCategory();
    if (ids.length === 0) return;
    currentIndex = Math.floor(Math.random() * ids.length);
    setLeagueUI();
    refreshTeamCard();
});

function handleTeamChosen(id) {
    if (teamSelectionMode === 'WC') {
        document.getElementById('team-selection').style.display = 'none';
        teamSelectionMode = 'FRIENDLY';
        selectionStep = 1;
        initWorldCup(id);
        playWorldCupMusic();
        return;
    }
    if (teamSelectionMode === 'BR') {
        document.getElementById('team-selection').style.display = 'none';
        teamSelectionMode = 'FRIENDLY';
        selectionStep = 1;
        initBrasileirao(id);
        playBrasileiraoMusic();
        return;
    }

    if (selectionStep === 1) {
        myTeamData = teamsData[id];
        myTeamId = id;
        // Time diferente do escolhido antes: qualquer escalação manual salva não vale mais.
        manualLineup1 = null; manualLineupFormation = null; manualLineupTeamId = null;
        if (gameMode === 'CVC') {
            selectionTitle.innerText = "ESCOLHA O TIME 2";
            selectionTitle.style.color = "#DD0000";
            selectionStep = 2;
            openTeamSelection(null, { categoriesEnabled: true, categoryIndex: currentCategoryIndex, excludeId: id });
        } else {
            document.getElementById('team-selection').style.display = 'none';
            document.getElementById('formation-selection').style.display = 'flex';
            return;
        }
    } else {
        oppTeamData = teamsData[id];
        oppTeamId = id;
        document.getElementById('team-selection').style.display = 'none';
        if (gameMode === 'CVC' || gameMode === 'COACH') {
            gameSpeed = 1;
            document.querySelectorAll('.speed-btn').forEach(b => b.classList.remove('active'));
            document.getElementById('btn-speed-1').classList.add('active');
            speedControls.style.display = 'flex';
        } else {
            speedControls.style.display = 'none';
        }
        openPreMatchSettings({ kind: 'FRIENDLY', knockout: false }, () => {
            setupMatch();
            startGameLoop();
        }, () => {
            selectionTitle.innerText = gameMode === 'CVC' ? "ESCOLHA O TIME 2" : "ESCOLHA O ADVERSÁRIO";
            selectionTitle.style.color = "#DD0000";
            openTeamSelection(null, { categoriesEnabled: true, categoryIndex: currentCategoryIndex, excludeId: myTeamId });
            document.getElementById('team-selection').style.display = 'flex';
            matchState = 'TEAM_SEL';
        });
    }
}

function confirmTeamSelection() {
    const ids = idsForCurrentCategory();
    if (ids.length === 0) return;
    handleTeamChosen(ids[currentIndex]);
}
btnTeamConfirm.addEventListener('click', confirmTeamSelection);

document.getElementById('btn-team-back').addEventListener('click', () => {
    document.getElementById('team-selection').style.display = 'none';

    // Veio do fluxo de Copa do Mundo ou Brasileirão (escolha única de seleção/time)
    if (teamSelectionMode === 'WC' || teamSelectionMode === 'BR') {
        document.getElementById('difficulty-selection').style.display = 'flex';
        return;
    }

    // Fluxo amistoso (FRIENDLY)
    if (selectionStep === 2) {
        if (gameMode === 'CVC') {
            // Volta para a escolha do 1º time, remontando o carrossel sem exclusão
            selectionStep = 1;
            myTeamData = null;
            myTeamId = null;
            selectionTitle.innerText = "ESCOLHA SEU TIME";
            selectionTitle.style.color = "#FFEA00";
            openTeamSelection(null, { categoriesEnabled: true, categoryIndex: currentCategoryIndex });
            document.getElementById('team-selection').style.display = 'flex';
        } else {
            // Modo 1 jogador: a escolha do adversário veio depois da formação tática
            // e da escalação — volta pra tela de escalação, não pra de formação.
            openLineupEditor('PREMATCH', () => {
                selectionTitle.innerText = "ESCOLHA O ADVERSÁRIO";
                selectionTitle.style.color = "#DD0000";
                openTeamSelection(null, { categoriesEnabled: true, categoryIndex: currentCategoryIndex, excludeId: myTeamId });
                document.getElementById('team-selection').style.display = 'flex';
            });
        }
        return;
    }

    // selectionStep === 1
    if (gameMode === 'PVC' || gameMode === 'COACH') {
        document.getElementById('difficulty-selection').style.display = 'flex';
    } else {
        document.getElementById('mode-selection').style.display = 'flex';
    }
});

document.getElementById('btn-form-back').addEventListener('click', () => {
    document.getElementById('formation-selection').style.display = 'none';
    document.getElementById('team-selection').style.display = 'flex';
});

document.querySelectorAll('.form-btn').forEach(btn => {
    btn.addEventListener('click', function() {
        playerFormation = this.getAttribute('data-form');
        document.getElementById('formation-selection').style.display = 'none';
        // Antes de escolher o adversário, deixa o jogador escalar seus 11 titulares.
        openLineupEditor('PREMATCH', () => {
            selectionTitle.innerText = "ESCOLHA O ADVERSÁRIO";
            selectionTitle.style.color = "#DD0000";
            openTeamSelection(null, { categoriesEnabled: true, categoryIndex: currentCategoryIndex, excludeId: myTeamId });
            document.getElementById('team-selection').style.display = 'flex';
            selectionStep = 2;
        });
    });
});

document.getElementById('btn-next-half').addEventListener('click', () => advanceMatchPeriod());

// ======================================================
// TECLADO
// ======================================================
const keys = { ArrowUp: false, ArrowDown: false, ArrowLeft: false, ArrowRight: false, e: false, s: false, d: false, a: false, q: false, w: false };
const GAME_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyE', 'KeyS', 'KeyD', 'KeyA', 'KeyQ', 'KeyW'];

window.addEventListener('keydown', (e) => {
    if (typeof cameraMenuOpen !== 'undefined' && cameraMenuOpen) return; // camera-menu.js trata
    // Navegação pelo carrossel de seleção de time: ← → troca de time, ↑ foca a
    // liga (e então ← → trocam de liga), ↓ ou Enter volta/confirma.
    if (matchState === 'TEAM_SEL') {
        if (e.code === 'ArrowUp') { e.preventDefault(); setLeagueFocused(true); return; }
        if (e.code === 'ArrowDown') { e.preventDefault(); setLeagueFocused(false); return; }
        if (e.code === 'ArrowLeft') { e.preventDefault(); leagueFocused ? stepLeague(-1) : stepTeam(-1); return; }
        if (e.code === 'ArrowRight') { e.preventDefault(); leagueFocused ? stepLeague(1) : stepTeam(1); return; }
        if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); confirmTeamSelection(); return; }
    }
    if (GAME_KEYS.indexOf(e.code) !== -1) e.preventDefault();
    if (e.code === 'ArrowUp') keys.ArrowUp = true;
    if (e.code === 'ArrowDown') keys.ArrowDown = true;
    if (e.code === 'ArrowLeft') keys.ArrowLeft = true;
    if (e.code === 'ArrowRight') keys.ArrowRight = true;
    if (e.code === 'KeyE') keys.e = true;
    if (e.code === 'KeyS') keys.s = true;
    if (e.code === 'KeyD') keys.d = true;
    if (e.code === 'KeyA') keys.a = true;
    if (e.code === 'KeyQ') keys.q = true;
    if (e.code === 'KeyW') keys.w = true;
    if (typeof handleReplayPenaltyKey === 'function' && handleReplayPenaltyKey(e)) return;
    if (typeof handleTacticsKey === 'function' && handleTacticsKey(e)) return;
    if (e.code === 'KeyT') {
        e.preventDefault();
        if (!e.repeat) toggleTechnicalArea();
        return;
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault();
        if (technicalAreaOpen) { closeTechnicalArea(true); pauseGame(); }
        else if (matchState === 'PAUSED') resumeGame();
        else if (canPause()) pauseGame();
    }
});
window.addEventListener('keyup', (e) => {
    if (typeof cameraMenuOpen !== 'undefined' && cameraMenuOpen) {
        Object.keys(keys).forEach(k => { keys[k] = false; });
        return;
    }
    if (GAME_KEYS.indexOf(e.code) !== -1) e.preventDefault();
    if (e.code === 'ArrowUp') keys.ArrowUp = false;
    if (e.code === 'ArrowDown') keys.ArrowDown = false;
    if (e.code === 'ArrowLeft') keys.ArrowLeft = false;
    if (e.code === 'ArrowRight') keys.ArrowRight = false;
    if (e.code === 'KeyE') keys.e = false;
    if (e.code === 'KeyS') keys.s = false;
    if (e.code === 'KeyD') keys.d = false;
    if (e.code === 'KeyA') keys.a = false;
    if (e.code === 'KeyQ') keys.q = false;
    if (e.code === 'KeyW') keys.w = false;
    if (typeof handleTacticsKeyUp === 'function') handleTacticsKeyUp(e);
});

function lerp(a, b, f) { return a + (b - a) * f; }
function clamp(v, mn, mx) { return Math.max(mn, Math.min(mx, v)); }

// ======================================================
// PAUSA
// ======================================================
let matchStateBeforePause = null;
const pauseOverlayEl = document.getElementById('pause-overlay');
const pauseBtnEl = document.getElementById('btn-pause');
const PAUSABLE_STATES = ['INTRO_WALK', 'INTRO_LINEUP', 'INTRO_ROSTERS', 'INTRO_DISPERSE', 'PLAYING', 'PENALTIES'];

function canPause() { return PAUSABLE_STATES.indexOf(matchState) !== -1; }
function showPauseButton() { if (pauseBtnEl) pauseBtnEl.style.display = 'flex'; }
function hidePauseButton() { if (pauseBtnEl) pauseBtnEl.style.display = 'none'; }

function pauseGame() {
    if (!canPause()) return;
    if (technicalAreaOpen) closeTechnicalArea(true);
    matchStateBeforePause = matchState;
    matchState = 'PAUSED';
    if (pauseOverlayEl) pauseOverlayEl.style.display = 'flex';
    // Escalação/substituições só fazem sentido pra quem está controlando um time (modo 1 Jogador)
    const btnLineup = document.getElementById('btn-pause-lineup');
    if (btnLineup) btnLineup.style.display = 'none';
    const btnTech = document.getElementById('btn-pause-technical');
    if (btnTech) btnTech.style.display = ((gameMode === 'PVC' || gameMode === 'COACH') && matchStateBeforePause === 'PLAYING') ? 'flex' : 'none';
}

function resumeGame() {
    if (typeof closeCameraMenu === 'function') closeCameraMenu(false);
    if (matchState !== 'PAUSED' || !matchStateBeforePause) return;
    matchState = matchStateBeforePause;
    matchStateBeforePause = null;
    if (pauseOverlayEl) pauseOverlayEl.style.display = 'none';
    startGameLoop();
}

if (pauseBtnEl) pauseBtnEl.addEventListener('click', pauseGame);
const btnPauseTechnicalEl = document.getElementById('btn-pause-technical');
if (btnPauseTechnicalEl) btnPauseTechnicalEl.addEventListener('click', () => {
    resumeGame();
    openTechnicalArea();
});
const btnResumeEl = document.getElementById('btn-resume');
if (btnResumeEl) btnResumeEl.addEventListener('click', resumeGame);
const btnPauseExitEl = document.getElementById('btn-pause-exit');
if (btnPauseExitEl) btnPauseExitEl.addEventListener('click', () => {
    audioManager.stop();
    location.reload();
});

let scoreMyTeam = 0, scoreOppTeam = 0;
let lastGoalTeam = 0, lastGoalTimer = 0; // destaque do placar logo após o gol
let isGoalScored = false;
let goalResetTimer = 0; // quadros de comemoração até a saída de bola (watchdog no step)
let messageTimer = 0, matchMessage = "";
let globalPossession = 0;
let activePlayer = null;
let referee = { x: FIELD_MID_X - 320, y: FIELD_MID_Y + 370, vx: 0, vy: 0, facingX: 1, facingY: 0, moving: false, animPhase: 0, whistle: 0, cardFlash: 0, cardColor: '#FFD84D' };
let teamCards = { 1: { yellow: 0, red: 0 }, 2: { yellow: 0, red: 0 } };
// `particles` (papel picado / confete) e as funções que o animam agora moram
// em animacao.js, junto com o resto das animações de celebração do jogo.

function resetReferee() {
    referee = { x: FIELD_MID_X - 320, y: FIELD_MID_Y + 370, vx: 0, vy: 0, facingX: 1, facingY: 0, moving: false, animPhase: 0, whistle: 0, cardFlash: 0, cardColor: '#FFD84D' };
}

// Posicionamento do árbitro: sistema diagonal, PERTO do lance (pedido do
// Rômulo: antes ficava longe demais). Alvo a ~276px da bola e distância
// mínima de 190px: acompanha a jogada de perto, sem ficar colado nela nem
// atrapalhar passe/chute, desviando dos jogadores.
const REFEREE_TARGET_BACK = 225;   // atrás da linha da bola
const REFEREE_TARGET_SIDE = 250;   // deslocado para o lado
const REFEREE_MIN_BALL_DIST = 230; // nunca mais perto que isto da bola
function updateReferee() {
    const focusX = ball.owner ? ball.owner.x : ball.x;
    const focusY = ball.owner ? ball.owner.y : ball.y;
    const attackDir = ball.owner ? ball.owner.attackDir : (focusX > FIELD_MID_X ? 1 : -1);
    // Diagonal: quando a bola está num lado do campo, o juiz fica no quadrante
    // diagonal oposto, olhando o lance de frente e de lado.
    const side = focusY < FIELD_MID_Y ? 1 : -1;
    let targetX = focusX - attackDir * REFEREE_TARGET_BACK;
    let targetY = focusY + side * REFEREE_TARGET_SIDE;
    // Perto das áreas, aproxima-se da entrada da área sem entrar nela.
    if (Math.abs(focusX - FIELD_LEFT) < PENALTY_BOX_DEPTH || Math.abs(focusX - FIELD_RIGHT) < PENALTY_BOX_DEPTH) {
        targetX = focusX - attackDir * 185;
        targetY = FIELD_MID_Y + side * 285;
    }
    targetX = clamp(targetX, FIELD_LEFT + 70, FIELD_RIGHT - 70);
    targetY = clamp(targetY, FIELD_TOP + 70, FIELD_BOTTOM - 70);
    // Distância mínima da bola: se o alvo cair perto demais, empurra para fora.
    const dBall = Math.hypot(targetX - focusX, targetY - focusY);
    if (dBall < REFEREE_MIN_BALL_DIST) {
        const push = (REFEREE_MIN_BALL_DIST - Math.max(dBall, 1));
        targetX += ((targetX - focusX) / Math.max(dBall, 1)) * push;
        targetY += ((targetY - focusY) / Math.max(dBall, 1)) * push;
    }
    // Não atravessa jogadores: desvia de quem estiver no caminho.
    allPlayers.forEach(pl => {
        const d = Math.hypot(targetX - pl.x, targetY - pl.y);
        if (d > 0 && d < 70) { targetX += ((targetX - pl.x) / d) * (70 - d); targetY += ((targetY - pl.y) / d) * (70 - d); }
    });
    targetX = clamp(targetX, FIELD_LEFT + 50, FIELD_RIGHT - 50);
    targetY = clamp(targetY, FIELD_TOP + 50, FIELD_BOTTOM - 50);

    const dx = targetX - referee.x, dy = targetY - referee.y;
    const dist = Math.hypot(dx, dy);
    const speed = dist > 520 ? 4.2 : dist > 220 ? 3.2 : 2.2; // corre atrás do lance, anda perto dele
    const wantVx = dist > 14 ? (dx / dist) * Math.min(speed, dist * 0.045 + 0.7) : 0;
    const wantVy = dist > 14 ? (dy / dist) * Math.min(speed, dist * 0.045 + 0.7) : 0;
    referee.vx = lerp(referee.vx, wantVx, 0.08);
    referee.vy = lerp(referee.vy, wantVy, 0.08);
    referee.x += referee.vx; referee.y += referee.vy;
    referee.moving = Math.hypot(referee.vx, referee.vy) > 0.35;
    if (referee.moving) referee.animPhase += 0.32;
    // Olha para a bola, como um árbitro de verdade.
    const look = Math.hypot(focusX - referee.x, focusY - referee.y) || 1;
    referee.facingX = (focusX - referee.x) / look;
    referee.facingY = (focusY - referee.y) / look;
    if (referee.cardFlash > 0) referee.cardFlash--;
}

function awardCard(teamId, player, color) {
    if (!teamId || !player || player.isSentOff) return;
    referee.cardFlash = 150; referee.cardColor = color === 'red' ? '#FF3B3B' : '#FFD84D'; referee.whistle = 70;
    if (typeof stadiumReaction === 'function') stadiumReaction('boo', teamId);
    if (!player.cardState) player.cardState = { yellow: 0, red: false };
    if (color === 'yellow') {
        player.cardState.yellow += 1;
        teamCards[teamId].yellow += 1;
        if (player.cardState.yellow >= 2 || teamCards[teamId].yellow >= 2) {
            player.cardState.red = true;
            player.isSentOff = true;
            teamCards[teamId].red += 1;
            matchMessage = `${player.pname.toUpperCase()} FOI EXPULSO!`;
            messageTimer = 140;
            player.x = FIELD_LEFT - 200;
            player.y = FIELD_MID_Y;
            return;
        }
        matchMessage = `${player.pname.toUpperCase()} CARTÃO AMARELO!`;
        messageTimer = 100;
    } else {
        player.cardState.red = true;
        player.isSentOff = true;
        teamCards[teamId].red += 1;
        matchMessage = `${player.pname.toUpperCase()} CARTÃO VERMELHO!`;
        messageTimer = 140;
        player.x = FIELD_LEFT - 200;
        player.y = FIELD_MID_Y;
    }
}

function applyFoul(tackler, victim, kind) {
    if (!tackler || !victim) return;
    const foulPack = {
        tackle: { msg: `${tackler.pname.toUpperCase()} COMETEU FALTA!`, card: 'yellow' }
    };
    const cfg = foulPack[kind] || foulPack.tackle;
    matchMessage = cfg.msg;
    messageTimer = 100;
    ball.owner = null;
    ball.vx = 0; ball.vy = 0; ball.vz = 0;
    if (victim && victim.teamId !== tackler.teamId) {
        const dirX = (victim.x - tackler.x) || 1;
        const dirY = (victim.y - tackler.y) || 0;
        const len = Math.hypot(dirX, dirY) || 1;
        ball.x = victim.x + (dirX / len) * 18;
        ball.y = victim.y + (dirY / len) * 18;
    }
    if (typeof noteBallTouch === 'function') noteBallTouch(victim, 'foul');
    awardCard(tackler.teamId, tackler, cfg.card);
    tackler.kickCooldown = 30;
    victim.kickCooldown = 14;
    victim.poseKind = 'fall'; victim.poseTimer = 45; // só visual: caído após a falta
}

// Arquibancadas, torcida, placas e textura do gramado moram em
// js/stadium96.js (ambiente completo estilo Futebol Brasileiro 96).

// ======================================================
// GOL EM CAIXA 3D ESTILO FUTEBOL BRASILEIRO 96
// ======================================================
// Caixa com profundidade de verdade no ângulo da câmera: traves e travessão
// brancos e grossos na boca do gol, fundo inclinado (mais baixo atrás),
// rede semitransparente cinza de malha diagonal fina nos painéis do fundo,
// das laterais e do teto inclinado — dá pra ver o goleiro através dela.
// A rede é estática, como no original. Desenhado em coordenadas de tela:
// a base de cada ponto vem da projeção do campo e a altura sobe na vertical.
const GOAL_HEIGHT = 90;        // altura do travessão na tela (acima do goleiro)
const GOAL_BACK_HEIGHT = 51;   // altura do fundo inclinado
const GOAL_DEPTH_WORLD = 78;  // profundidade da caixa, em unidades do campo
function drawGoal96(gx, side) {
    const dir = side === 0 ? -1 : 1; // para fora do campo
    const camH = effectiveCameraParams().height;
    // Atrás do gol, a altura da caixa acompanha a profundidade: o gol do
    // fundo fica menor e o de perto (atrás da câmera) maior, coerente
    // com jogadores/bola. Nas outras câmeras o fator é 1, como sempre.
    const depthScale = lerp(1, clamp(perspAt(gx, FIELD_MID_Y) / 0.95, 0.72, 1.18),
        CAM_VERTICALITY * CAM_VERTICALITY);
    const z = actorViewScale() * depthScale *
        (camH <= 60 ? 1 : Math.max(0.4, 1 - (camH - 60) * 0.014));
    // Cantos da boca do gol e do fundo, projetados do campo.
    const mouthTop = worldToScreen(gx, GOAL_TOP);
    const mouthBottom = worldToScreen(gx, GOAL_BOTTOM);
    const backTop = worldToScreen(gx + dir * GOAL_DEPTH_WORLD, GOAL_TOP);
    const backBottom = worldToScreen(gx + dir * GOAL_DEPTH_WORLD, GOAL_BOTTOM);
    const up = (p, h) => ({ x: p.x, y: p.y - h * z });
    const mT = up(mouthTop, GOAL_HEIGHT), mB = up(mouthBottom, GOAL_HEIGHT);
    const bT = up(backTop, GOAL_BACK_HEIGHT), bB = up(backBottom, GOAL_BACK_HEIGHT);

    // Sombra da caixa no gramado.
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.moveTo(mouthTop.x, mouthTop.y); ctx.lineTo(mouthBottom.x, mouthBottom.y);
    ctx.lineTo(backBottom.x, backBottom.y); ctx.lineTo(backTop.x, backTop.y);
    ctx.closePath(); ctx.fill();

    // Painéis da rede: fundo, lateral de cima, lateral de baixo e teto inclinado.
    const panels = [
        [backTop, backBottom, bB, bT],          // fundo
        [mouthTop, backTop, bT, mT],            // lateral (trave de cima)
        [mouthBottom, backBottom, bB, mB],      // lateral (trave de baixo)
        [mT, mB, bB, bT]                        // teto inclinado
    ];
    panels.forEach(panel => drawNetPanel(panel, z));

    // Estrutura: fundo e trilhos laterais mais finos, boca do gol grossa.
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const rail = (a, b, w, color) => {
        ctx.strokeStyle = color; ctx.lineWidth = w * z;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    };
    const frameBack = '#cfd8dc', frameFront = '#ffffff';
    rail(backTop, bT, 3.5, frameBack);
    rail(backBottom, bB, 3.5, frameBack);
    rail(bT, bB, 3.5, frameBack);
    rail(mT, bT, 3, frameBack);
    rail(mB, bB, 3, frameBack);
    rail(mouthTop, backTop, 2.5, frameBack);
    rail(mouthBottom, backBottom, 2.5, frameBack);
    // Sombra leve atrás das traves da frente, para destacar do gramado.
    const sh = (p) => ({ x: p.x + 2 * z, y: p.y + 2 * z });
    rail(sh(mouthTop), sh(mT), 7, 'rgba(0,0,0,0.30)');
    rail(sh(mouthBottom), sh(mB), 7, 'rgba(0,0,0,0.30)');
    rail(sh(mT), sh(mB), 7, 'rgba(0,0,0,0.30)');
    rail(mouthTop, mT, 7, frameFront);
    rail(mouthBottom, mB, 7, frameFront);
    rail(mT, mB, 7, frameFront);
}
// Um painel da rede: véu semitransparente + malha diagonal fina recortada
// no formato do painel.
function drawNetPanel(points, z) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(205,220,226,0.14)';
    ctx.fill();
    ctx.clip();
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const step = 9 * z, span = (maxX - minX) + (maxY - minY);
    ctx.strokeStyle = 'rgba(232,240,243,0.42)';
    ctx.lineWidth = Math.max(0.7, 1 * z);
    ctx.beginPath();
    for (let d = -span; d < span; d += step) {
        ctx.moveTo(minX + d, minY); ctx.lineTo(minX + d + (maxY - minY), maxY);
        ctx.moveTo(minX + d, maxY); ctx.lineTo(minX + d + (maxY - minY), minY);
    }
    ctx.stroke();
    ctx.restore();
}
function drawGoals() {
    [FIELD_LEFT, FIELD_RIGHT].forEach((gx, side) => drawGoal96(gx, side));
}

function drawReferee() {
    // Árbitro no mesmo modelo estilo Futebol 96 dos jogadores: camisa
    // preta com faixa amarela, calção preto, meião preto; cartão sobe na
    // mão quando ele aplica um (referee.cardFlash).
    const s = perspAt(referee.x, referee.y) * 1.35 * actorViewScale();
    const sp = worldToScreen(referee.x, referee.y);
    const x = sp.x, y = sp.y;
    const skin = '#c88958', hair = '#241a12';

    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath(); ctx.ellipse(x, y + 17 * s, 13 * s, 5.5 * s, 0, 0, Math.PI * 2); ctx.fill();

    const sv = facingScreenVector(referee.facingX, referee.facingY);
    const svx = sv.x, svy = sv.y;
    const view = svy < -0.32 ? (Math.abs(svx) > 0.75 ? 'diagBack' : 'back')
        : svy > 0.32 ? (Math.abs(svx) > 0.75 ? 'diagFront' : 'front') : 'side';
    const showingCard = referee.cardFlash > 0;
    const pose = showingCard ? 'card' : referee.moving ? 'run' : 'stand';
    drawPlayer96Cached(ctx, x, y + 17 * s, 56 * s, {
        view, pose, flip: svx < 0, phase: referee.animPhase,
        number: 0, skin, hair,
        kit: { shirt: '#15151c', shirt2: '#15151c', pattern: 'referee', shorts: '#0b0b10', sock: '#15151c', trim: '#FFEA00' },
    });
    if (showingCard) {
        // cartão na mão erguida (lado direito do sprite, espelha com flip)
        const dir = svx < 0 ? -1 : 1;
        const u = 56 * s / 48;
        const cx = x + dir * 11.3 * u, cy = y + 17 * s - 51 * u;
        ctx.fillStyle = referee.cardColor;
        ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1;
        ctx.fillRect(cx - 2.2 * u, cy - 3.2 * u, 4.4 * u, 6.4 * u);
        ctx.strokeRect(cx - 2.2 * u, cy - 3.2 * u, 4.4 * u, 6.4 * u);
    }
    if (referee.whistle > 0) {
        referee.whistle--;
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.font = `${8 * s}px "Press Start 2P"`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('♪', x + 12 * s, y - 34 * s);
    }
}

// ======================================================
// UNIFORME DO GOLEIRO
// ======================================================
// Camisa e calção do goleiro sempre diferentes do time de linha dele, do
// adversário e do outro goleiro: escolhe da paleta o par com maior distância
// de cor para os uniformes em campo (e para o goleiro já escolhido).
const GK_KIT_PALETTE = [
    { shirt: '#ffe600', shorts: '#111111', sock: '#ffe600', trim: '#111111' },
    { shirt: '#ff7a00', shorts: '#101828', sock: '#ff7a00', trim: '#101828' },
    { shirt: '#00d5ff', shorts: '#071f4d', sock: '#00d5ff', trim: '#071f4d' },
    { shirt: '#ff2fb3', shorts: '#160a24', sock: '#ff2fb3', trim: '#160a24' },
    { shirt: '#7dff00', shorts: '#2b1055', sock: '#7dff00', trim: '#2b1055' },
    { shirt: '#ffffff', shorts: '#c40000', sock: '#ffffff', trim: '#c40000' },
    { shirt: '#6a00ff', shorts: '#ffe600', sock: '#6a00ff', trim: '#ffe600' }, // roxo: preto é do juiz
    { shirt: '#00c853', shorts: '#ffffff', sock: '#00c853', trim: '#ffffff' }
];
function hexRgb(hex) {
    const n = parseInt(String(hex || '#000000').replace('#', ''), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function colorDistance(a, b) {
    const x = hexRgb(a), y = hexRgb(b);
    return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}
function goalkeeperKitFor(teamData, oppData, otherGkKit) {
    const avoidShirts = [teamData && teamData.shirt, oppData && oppData.shirt, otherGkKit && otherGkKit.shirt].filter(Boolean);
    const avoidShorts = [teamData && teamData.shorts, oppData && oppData.shorts, otherGkKit && otherGkKit.shorts].filter(Boolean);
    let best = GK_KIT_PALETTE[0], bestScore = -Infinity;
    GK_KIT_PALETTE.forEach(kit => {
        const shirtScore = Math.min(...avoidShirts.map(c => colorDistance(kit.shirt, c)));
        const shortsScore = Math.min(...avoidShorts.map(c => colorDistance(kit.shorts, c)));
        const score = shirtScore * 1.6 + shortsScore;
        if (score > bestScore) { bestScore = score; best = kit; }
    });
    return best;
}
function kitForPlayerSlot(teamData, oppData, role, otherGkKit) {
    return role === 'GK' ? goalkeeperKitFor(teamData, oppData, otherGkKit) : teamData;
}

// ======================================================
// SETUP DA PARTIDA (ESCALAÇÃO EM CAMPO)
// ======================================================
let allPlayers = [];
let closestToBall = { 1: null, 2: null };
let teamBenches = { 1: [], 2: [] };
// Titulares de cada time nesta partida (dados "de elenco": nome/número/pos/overall),
// guardados na ordem da formação — usados pelo painel de escalações antes do jogo.
let matchStarters = { 1: [], 2: [] }; // reservas do elenco (22 - 11 titulares) de cada time nesta partida

function setupMatch() {
    // Antes de rolar a bola, faz o sorteio de cara ou coroa (define lado do campo e quem começa com a bola)
    showCoinToss(() => {
        finishMatchSetup();
        startGameLoop();
    });
}

function finishMatchSetup() {
    // Partida nova começa do zero: sem isto, amistoso herdava placar,
    // estatísticas, tempo e cartões da partida anterior (só o fluxo de
    // torneio resetava).
    scoreMyTeam = 0; scoreOppTeam = 0;
    stats = { possession1: 0, possession2: 0, possessionNeutral: 0, shots1: 0, shots2: 0, throwIns1: 0, throwIns2: 0, corners1: 0, corners2: 0, goalKicks1: 0, goalKicks2: 0, crosses1: 0, crosses2: 0, headers1: 0, headers2: 0, savesFront: 0, savesSide: 0, savesOver: 0, savesCatch: 0, savesPunch: 0 };
    currentHalf = 1;
    matchTimer = HALF_DURATION;
    teamCards = { 1: { yellow: 0, red: 0 }, 2: { yellow: 0, red: 0 } };
    isGoalScored = false;
    globalPossession = 0;
    resetReplayPenaltyState();
    resetMatchTactics(); // time 1: tática do pré-jogo; time 2: tática própria da CPU
    resetReferee();
    if (typeof resetStadiumMatchState === 'function') resetStadiumMatchState();
    else { buildPitchTexture(); generateCrowd(); }
    allPlayers = []; activePlayer = null; ball.owner = null; ball.lastKickPlayer = null; ball.lastTouchPlayer = null; ball.lastTouchTeam = 0; ball.shotInfo = null; if (typeof resetRestartState === 'function') resetRestartState();
    ball.x = FIELD_MID_X; ball.y = FIELD_MID_Y; ball.z = 0; ball.vx = 0; ball.vy = 0; ball.vz = 0;
    camera.x = FIELD_MID_X; camera.y = FIELD_MID_Y - 20;
    matchViewZoom = 0.55 * cameraZoomFactor(); matchSpriteScale = 0.80 * Math.pow(cameraZoomFactor(), 0.65);

    // Gera (ou recupera, se já gerado antes) o elenco de 22 jogadores de cada time.
    const squad1 = generateSquadForTeam(myTeamId);
    const squad2 = generateSquadForTeam(oppTeamId);

    // teamDefendingLeft (definido no cara-ou-coroa) decide se o time 1 fica com a formação do lado
    // esquerdo (padrão) ou espelhada do lado direito do campo.
    const form1 = getFormationCoordinates(playerFormation, teamDefendingLeft === 1 ? 1 : 2);
    const oppFormChoices = ['4-4-2', '4-3-3', '3-5-2'];
    const oppForm = oppFormChoices[Math.floor(Math.random() * oppFormChoices.length)];
    const form2 = getFormationCoordinates(oppForm, teamDefendingLeft === 1 ? 2 : 1);

    // Escala os 11 titulares de cada time. Se o jogador escalou manualmente o
    // time 1 na tela de Escalação (pra esta mesma formação/time), usa a escolha
    // dele; caso contrário (CPU vs CPU, torneios, ou nenhuma escalação salva),
    // cai no automático: melhor jogador do elenco por posição exigida na formação.
    const useManualLineup1 = (gameMode === 'PVC' || gameMode === 'COACH') && manualLineup1 && manualLineup1.length === form1.length &&
        manualLineupTeamId === myTeamId && manualLineupFormation === playerFormation;
    const lineup1 = useManualLineup1 ? pickStartersFromManual(squad1, form1, manualLineup1) : pickStartersFromSquad(squad1, form1);
    const lineup2 = pickStartersFromSquad(squad2, form2);
    teamBenches[1] = lineup1.bench;
    teamBenches[2] = lineup2.bench;
    matchStarters[1] = lineup1.starters.map(e => e.player);
    matchStarters[2] = lineup2.starters.map(e => e.player);
    teamSubsUsed[1] = 0; teamSubsUsed[2] = 0;

    const gkKit1 = goalkeeperKitFor(myTeamData, oppTeamData, null);
    const gkKit2 = goalkeeperKitFor(oppTeamData, myTeamData, gkKit1);
    lineup1.starters.forEach((entry, i) => {
        const f = entry.slot;
        const kit = f.role === 'GK' ? gkKit1 : myTeamData;
        const pl = new Player(kit.shirt, kit.shorts, kit.sock, kit.trim, 1, f.role, f.p[0], f.p[1], entry.player, kit);
        pl.x = FIELD_MID_X - 55; pl.y = FIELD_BOTTOM + 90 + i * 28;
        pl.slotIndex = i;
        pl.lineupX = FIELD_MID_X - 310 + i * 62; pl.lineupY = FIELD_MID_Y - 135;
        allPlayers.push(pl);
    });
    lineup2.starters.forEach((entry, i) => {
        const f = entry.slot;
        const kit = f.role === 'GK' ? gkKit2 : oppTeamData;
        const pl = new Player(kit.shirt, kit.shorts, kit.sock, kit.trim, 2, f.role, f.p[0], f.p[1], entry.player, kit);
        pl.x = FIELD_MID_X + 55; pl.y = FIELD_BOTTOM + 90 + i * 28;
        pl.slotIndex = i;
        pl.lineupX = FIELD_MID_X - 310 + i * 62; pl.lineupY = FIELD_MID_Y + 135;
        allPlayers.push(pl);
    });

    matchState = 'INTRO_WALK';
    matchTimer = HALF_DURATION;
    showPauseButton();
    showTechnicalButton();
    // Entrada das equipes: multidão + fanfarra curta original.
    playMatchMusic();
    if (typeof audioManager.playEffect === 'function') audioManager.playEffect('entrance', 0.9);
    if (typeof stadiumReaction === 'function') stadiumReaction('save', 1);
}

// Garante que, no momento do pontapé inicial, nenhum jogador de linha fique no campo de ataque
// (regra do impedimento no início de jogo): cada time fica no seu próprio lado do campo.
function getKickoffX(baseX, teamId) {
    const margin = 20;
    const defendsLeft = (teamId === teamDefendingLeft);
    return defendsLeft ? Math.min(baseX, FIELD_MID_X - margin) : Math.max(baseX, FIELD_MID_X + margin);
}

// Dá a posse de bola ao time que tem direito ao pontapé inicial (jogador de linha mais perto do centro)
function giveKickoffPossession(team) {
    let best = null, bestDist = Infinity;
    allPlayers.forEach(p => {
        if (p.teamId === team && p.role !== 'GK') {
            const d = Math.hypot(p.x - FIELD_MID_X, p.y - FIELD_MID_Y);
            if (d < bestDist) { bestDist = d; best = p; }
        }
    });
    if (best) {
        assignBallOwner(best);
        // Saída humana parada não trava a partida: sem tecla por ~6s, o
        // jogador toca a bola sozinho (qualquer tecla zera o relógio).
        if (team === 1 && isHumanPlaying()) ball.kickoffIdleTimer = 360;
    }
}

// Substituição automática de intervalo: o titular de linha mais desgastado (menor
// stamina) é trocado pelo melhor reserva do elenco na mesma posição, se houver um
// disponível. Usa a profundidade do elenco (banco) que o resto do jogo não usava.
function applyHalftimeSubstitutions() {
    allPlayers.forEach(p => { p.stamina = clamp(p.stamina + 12, 0, 100); }); // descanso no intervalo

    [1, 2].forEach(teamId => {
        // Respeita o limite de substituições da partida (o mesmo limite usado na
        // tela de Escalação, MAX_SUBSTITUTIONS substituições por time por jogo).
        if (teamSubsUsed[teamId] >= MAX_SUBSTITUTIONS) return;

        const bench = teamBenches[teamId];
        if (!bench || bench.length === 0) return;

        const outfieldStarters = allPlayers.filter(p => p.teamId === teamId && p.role !== 'GK');
        let mostTired = null;
        outfieldStarters.forEach(p => { if (!mostTired || p.stamina < mostTired.stamina) mostTired = p; });
        if (!mostTired || mostTired.stamina > 78) return; // só substitui quem realmente está desgastado

        const candidateIdx = bench.findIndex(b => b.pos === mostTired.pos);
        if (candidateIdx === -1) return;
        const incoming = bench[candidateIdx];

        // devolve o titular cansado ao banco (dados "crus", sem desgaste acumulado)
        bench[candidateIdx] = { name: mostTired.pname, number: mostTired.number, pos: mostTired.pos, attrs: mostTired.attrs, overall: mostTired.overall };

        // aplica os dados do jogador que entra, mantendo a posição em campo do titular saído
        mostTired.pname = incoming.name; mostTired.number = incoming.number;
        mostTired.attrs = incoming.attrs; mostTired.overall = incoming.overall;
        mostTired.stamina = 100;
        mostTired.stats.speed = speedFromAttrs(mostTired.attrs, mostTired.overall);

        teamSubsUsed[teamId]++;
        matchMessage = `SUBSTITUIÇÃO: ${incoming.name.toUpperCase()} ENTRA EM CAMPO!`;
        messageTimer = 130;
    });
}

function resetPositionsForKickoff() {
    clearReplayBuffer();
    if (typeof pendingOffside !== 'undefined') pendingOffside = null;
    allPlayers.forEach(p => {
        p.x = getKickoffX(p.baseX, p.teamId); p.y = p.baseY;
        p.vx = 0; p.vy = 0; p.sprintTrail = []; p.kickCooldown = 0; p.celebSlot = null; p.dribbleTimer = 0; p.makingRun = false; p.runTimer = 0; p.recoveryTimer = 0;
    });
    ball.x = FIELD_MID_X; ball.y = FIELD_MID_Y; ball.z = 0; ball.vx = 0; ball.vy = 0; ball.vz = 0; ball.owner = null; ball.intendedReceiver = null; ball.shotInfo = null; ball.lastTouchPlayer = null; ball.lastTouchTeam = 0;
    if (typeof resetRestartState === 'function') resetRestartState();
    globalPossession = 0; activePlayer = null;
    giveKickoffPossession(kickoffTeam);
}

function showStatsScreen() {
    if (audioManager && typeof audioManager.playEffect === 'function') {
        audioManager.playEffect('whistle', 1);
        audioManager.playEffect('save', 0.75);
    }
    const endAction = penaltyResult ? 'FULLTIME'
        : periodEndAction(currentHalf, scoreMyTeam, scoreOppTeam, matchDrawMode);
    settleTechnicalAreaForTransition(endAction === 'FULLTIME');
    hidePauseButton();
    hideTechnicalButton();
    document.getElementById('stats-screen').style.display = 'flex';
    document.getElementById('stats-title').innerText = endAction === 'FULLTIME' ? "FIM DE JOGO" : periodEndTitle(currentHalf);
    document.getElementById('btn-next-half').innerText =
        endAction === 'SECOND_HALF' ? "INICIAR 2º TEMPO" :
        endAction === 'EXTRA_1' ? "INICIAR PRORROGAÇÃO" :
        endAction === 'EXTRA_2' ? "2º TEMPO DA PRORROGAÇÃO" :
        endAction === 'PENALTIES' ? "IR PARA OS PÊNALTIS" :
        (tournamentPendingCallback ? "VOLTAR AO TORNEIO" : "NOVA PARTIDA");
    const penaltyRow = document.getElementById('stat-penalty-row');
    const resultRow = document.getElementById('stat-result-row');
    if (penaltyRow) penaltyRow.style.display = penaltyResult ? 'flex' : 'none';
    if (penaltyResult) {
        document.getElementById('stat-penalty1').innerText = penaltyResult.score1;
        document.getElementById('stat-penalty2').innerText = penaltyResult.score2;
    }
    if (resultRow) {
        const winner = penaltyResult ? penaltyResult.winnerTeam
            : scoreMyTeam > scoreOppTeam ? 1 : scoreOppTeam > scoreMyTeam ? 2 : null;
        resultRow.style.display = endAction === 'FULLTIME' ? 'flex' : 'none';
        document.getElementById('stat-result-text').innerText = winner
            ? `${(winner === 1 ? myTeamData : oppTeamData).name} VENCEU${penaltyResult ? ' NOS PÊNALTIS' : extraTimePlayed ? ' NA PRORROGAÇÃO' : ''}!`
            : 'EMPATE!';
    }
    document.getElementById('stat-team1-name').innerText = myTeamData.name;
    document.getElementById('stat-team2-name').innerText = oppTeamData.name;

    let total = stats.possession1 + stats.possession2 + stats.possessionNeutral || 1;
    const p1 = Math.round((stats.possession1 / total) * 100);
    document.getElementById('stat-poss1').innerText = p1 + "%";
    document.getElementById('stat-poss2').innerText = Math.round((stats.possession2 / total) * 100) + "%";
    document.getElementById('stat-possN').innerText = Math.round((stats.possessionNeutral / total) * 100) + "%";
    document.getElementById('poss-bar-fill1').style.width = p1 + "%";
    document.getElementById('poss-bar-fill2').style.width = (100 - p1) + "%";
    document.getElementById('stat-shots1').innerText = stats.shots1;
    document.getElementById('stat-shots2').innerText = stats.shots2;
    document.getElementById('stat-score1').innerText = scoreMyTeam;
    document.getElementById('stat-score2').innerText = scoreOppTeam;
}

function handleIntroAnimation() {
    if (matchState === 'INTRO_WALK') {
        let done = true;
        allPlayers.forEach(p => {
            const dx = p.lineupX - p.x, dy = p.lineupY - p.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 4) {
                const stepLen = Math.min(7.2, dist);
                p.x += dx / dist * stepLen;
                p.y += dy / dist * stepLen;
                p.facingX = dx / dist; p.facingY = dy / dist;
                p.moving = true; p.animPhase += 0.42;
                done = false;
            } else {
                p.x = p.lineupX; p.y = p.lineupY;
                p.facingX = 0; p.facingY = 1; p.moving = false;
            }
        });
        if (done) { matchState = 'INTRO_LINEUP'; introTimer = 70; }
    } else if (matchState === 'INTRO_LINEUP') {
        allPlayers.forEach(p => { p.facingX = 0; p.facingY = 1; });
        introTimer--;
        if (introTimer <= 0) { matchState = 'INTRO_ROSTERS'; introTimer = 260; }
    } else if (matchState === 'INTRO_ROSTERS') {
        // Times perfilados e apresentados: mostra a escalação dos 11 titulares
        // de cada equipe antes de liberar o pontapé inicial.
        allPlayers.forEach(p => { p.facingX = 0; p.facingY = 1; });
        introTimer--;
        if (introTimer <= 0) matchState = 'INTRO_DISPERSE';
    } else if (matchState === 'INTRO_DISPERSE') {
        let done = true;
        allPlayers.forEach(p => {
            const kx = getKickoffX(p.baseX, p.teamId);
            p.x = lerp(p.x, kx, 0.06); p.y = lerp(p.y, p.baseY, 0.06);
            p.facingX = (kx - p.x > 0) ? 1 : -1;
            if (Math.hypot(p.x - kx, p.y - p.baseY) > 5) done = false;
            else { p.x = kx; p.y = p.baseY; }
        });
        if (done) {
            matchState = 'PLAYING';
            giveKickoffPossession(kickoffTeam);
            referee.whistle = 55;
            playMatchMusic();
        }
    }
}

// ======================================================
// GAME LOOP
// ======================================================
// ======================================================
// GAME LOOP
// ======================================================
let gameLoopRunning = false;
function startGameLoop() {
    // Vários fluxos pedem o loop (escolha de time, cara-ou-coroa, retomar da
    // pausa, torneio). Sem esta trava, cada pedido criava um loop paralelo e
    // o jogo rodava 2x, 3x... mais rápido a cada partida.
    if (gameLoopRunning) return;
    gameLoopRunning = true;
    requestAnimationFrame(gameLoop);
}

function gameLoop() {
    if (matchState === 'MENU' || matchState === 'MODE_SEL' || matchState === 'TEAM_SEL' || matchState === 'PREMATCH' || matchState === 'PAUSED') {
        gameLoopRunning = false;
        return;
    }

    const steps = (replayActive || varReview || offsideStoppage || (typeof restartState !== 'undefined' && restartState) || matchState === 'PENALTIES') ? 1 : (gameMode === 'CVC' || gameMode === 'COACH') ? gameSpeed : 1;
    for (let i = 0; i < steps; i++) step();

    requestAnimationFrame(gameLoop);
}

function step() {
    const time = Date.now() / 1000;

    let dEng = Infinity, dFla = Infinity, cEng = null, cFla = null;
    allPlayers.forEach(p => {
        const d = Math.hypot(ball.x - p.x, ball.y - p.y);
        if (p.teamId === 1 && d < dEng) { dEng = d; cEng = p; }
        if (p.teamId === 2 && d < dFla) { dFla = d; cFla = p; }
    });
    closestToBall[1] = cEng; closestToBall[2] = cFla;

    // Replay avança antes da câmera/pan p/ o enquadramento ser o do snapshot.
    const replayShowing = matchState === 'PLAYING' && updateGoalReplay();
    // VAR checando / apito de impedimento: jogo parado, relógio parado.
    if (matchState === 'PLAYING' && !replayShowing && !varReview && !offsideStoppage) updateOffsideTimers();
    const varShowing = matchState === 'PLAYING' && updateVarReview();
    const offsideShowing = matchState === 'PLAYING' && !varShowing && updateOffsideStoppage();
    const restartShowing = matchState === 'PLAYING' && !replayShowing && !varShowing && !offsideShowing && typeof updateRestart === 'function' && updateRestart();
    const frozenShowing = replayShowing || varShowing || offsideShowing || restartShowing;
    if (matchState === 'PLAYING' && restartShowing && restartState) { const rc = restartCameraTarget(restartState); updateCamera(rc.x, rc.y, 0.09); }
    else if (matchState === 'PLAYING' && !frozenShowing) updateCamera(ball.x, ball.y, 0.07, true);
    else if (matchState === 'INTRO_WALK' || matchState === 'INTRO_LINEUP' || matchState === 'INTRO_ROSTERS' || matchState === 'INTRO_DISPERSE') updateCamera(FIELD_MID_X, FIELD_MID_Y - 20, 0.05);
    else if (matchState !== 'PLAYING') updateCamera(FIELD_MID_X, FIELD_MID_Y, 0.05);

    if (matchState === 'PLAYING' && !frozenShowing) updateReferee();
    if (typeof updateStadiumAmbience === 'function') updateStadiumAmbience();

    ctx.save();
    let shakeDx = 0, shakeDy = 0;
    if (screenShake > 0) {
        shakeDx = (Math.random() - 0.5) * screenShake; shakeDy = (Math.random() - 0.5) * screenShake;
        screenShake *= 0.85; if (screenShake < 0.5) screenShake = 0;
    }
    // Câmera diagonal estilo Futebol 96: o plano do gramado é projetado no
    // ângulo inclinado; jogadores, juiz, bola e gols são desenhados depois,
    // em coordenadas de tela, em pé e sem deformação.
    updateMatchView();
    setView(shakeDx, shakeDy, matchViewZoom);
    drawStadiumGround(time);

    if (matchState === 'INTRO_WALK' || matchState === 'INTRO_LINEUP' || matchState === 'INTRO_ROSTERS' || matchState === 'INTRO_DISPERSE') {
        handleIntroAnimation();
        drawActorsSorted(true);
        drawStadiumOverlay(time);
    } else if (matchState === 'PLAYING' && frozenShowing) {
        // Replay do gol / VAR / apito: só os snapshots se mexem; relógio,
        // bola e jogadores da partida de verdade ficam intactos.
        drawActorsSorted(true);
        ball.draw(ctx);
        drawStadiumOverlay(time);
        if (restartShowing && typeof drawRestartOverlay === 'function') drawRestartOverlay();
        if (varShowing) drawVarLines();
        updateParticles(); drawParticles();
    } else if (matchState === 'PLAYING') {
        // Esquema novo (área técnica): posição-base desliza, sem teleporte.
        allPlayers.forEach(p => {
            if (p.targetBaseX != null) {
                p.baseX = lerp(p.baseX, p.targetBaseX, 0.035);
                p.baseY = lerp(p.baseY, p.targetBaseY, 0.035);
                if (Math.hypot(p.baseX - p.targetBaseX, p.baseY - p.targetBaseY) < 1.5) {
                    p.baseX = p.targetBaseX; p.baseY = p.targetBaseY;
                    p.targetBaseX = null; p.targetBaseY = null;
                }
            }
        });
        // Watchdogs anti soft-lock (quadros, não relógio de parede):
        if (isGoalScored) {
            if (goalResetTimer > 0) goalResetTimer--;
            // Com replay agendado, a saída espera a comemoração + replay.
            if (goalResetTimer <= 0 && goalCelebrationTimer <= 0 && !replayActive) {
                resetPositionsForKickoff();
                isGoalScored = false;
                celebrationTeamId = null;
                if (typeof goalPresentation !== 'undefined') goalPresentation = null;
            }
        } else if (ball.owner && ball.owner.role === 'GK' && ball.gkHoldTimer > 0) {
            if (--ball.gkHoldTimer <= 0) ball.owner.tryToKickBall('ai');
        } else if (ball.owner && ball.kickoffIdleTimer > 0) {
            const anyKey = keys.ArrowUp || keys.ArrowDown || keys.ArrowLeft || keys.ArrowRight || keys.e || keys.s || keys.d || keys.a;
            if (anyKey) ball.kickoffIdleTimer = 0;
            else if (--ball.kickoffIdleTimer <= 0) ball.owner.tryToKickBall('ai');
        }
        // Watchdog anti soft-lock do portador da CPU: ninguém segura a
        // bola por mais de ~12s sem decidir (visto em simulação CPU vs
        // CPU: partida inteira com a bola presa num jogador só).
        if (ball.owner && !isHumanPlaying()) {
            if (ball.ownerStallPlayer === ball.owner) ball.ownerStallFrames = (ball.ownerStallFrames || 0) + 1;
            else { ball.ownerStallPlayer = ball.owner; ball.ownerStallFrames = 0; }
            if (ball.ownerStallFrames > 720) {
                ball.ownerStallFrames = 0;
                ball.owner.decisionCooldown = 0;
                ball.owner.dribbleTimer = 0;
                ball.owner.tryToKickBall('ai');
            }
        } else {
            ball.ownerStallPlayer = null; ball.ownerStallFrames = 0;
        }
        ball.update();

        if (!isGoalScored) {
            matchTimer -= 1 / 60;
            if (ball.owner) { if (ball.owner.teamId === 1) stats.possession1++; else stats.possession2++; }
            else if (ball.intendedReceiver) { if (ball.intendedReceiver.teamId === 1) stats.possession1++; else stats.possession2++; }
            else stats.possessionNeutral++;
            if (matchTimer <= 0) {
                matchTimer = 0;
                matchState = currentHalf === 1 ? 'HALFTIME' : 'FULLTIME';
                showStatsScreen();
            }
        }

        if (isHumanPlaying()) {
            if (ball.owner && ball.owner.teamId === 1) { activePlayer = ball.owner; globalPossession = 1; }
            else {
                if (dEng < 30) globalPossession = 1; else if (dFla < 30) globalPossession = 2;
                const cEngHuman = (cEng && cEng.role === 'GK') ? null : cEng;
                if (!activePlayer && cEngHuman) activePlayer = cEngHuman;
                if (globalPossession === 1) { if (dEng < 20 && cEngHuman) activePlayer = cEngHuman; }
                else if (activePlayer) {
                    const distActive = Math.hypot(ball.x - activePlayer.x, ball.y - activePlayer.y);
                    if (dEng < distActive - 50 && cEngHuman) activePlayer = cEngHuman;
                }
            }
        } else {
            activePlayer = null; 
            if (ball.owner) globalPossession = ball.owner.teamId;
            else if (dEng < 30) globalPossession = 1; else if (dFla < 30) globalPossession = 2;
        }

        updateMatchTactics(); // contra-ataque (troca de posse) + mentalidade da CPU
        allPlayers.forEach(p => { p.isActive = (p === activePlayer) && !isGoalScored; p.update(p.teamId === globalPossession); });
        drawActorsSorted(true);
        ball.draw(ctx);
        drawStadiumOverlay(time);
        updateParticles(); drawParticles();
        recordReplayFrame();
    } else if (matchState === 'PENALTIES') {
        updatePenaltyShootout();
        drawActorsSorted(true);
        ball.draw(ctx);
        drawStadiumOverlay(time);
        updateParticles(); drawParticles();
    } else if (matchState === 'HALFTIME' || matchState === 'FULLTIME') {
        drawActorsSorted(false);
        ball.draw(ctx);
        drawStadiumOverlay(time);
        updateParticles(); drawParticles();
    }

    ctx.restore();
    // Corte de comemoração lateral do gol substitui o HUD normal; depois
    // dele o replay e a saída de bola seguem o fluxo existente.
    const goalSceneShowing = typeof drawGoalPresentation === 'function' && drawGoalPresentation();
    if (!goalSceneShowing) {
        if (matchState === 'INTRO_ROSTERS') drawIntroRosters(ctx);
        else if (matchState === 'PENALTIES') drawScoreBug();
        else drawScreenHUD();
        // Barrinha de carga por cima de tudo (inclusive do minimapa, que
        // antes a escondia quando o jogador estava no centro-baixo da
        // tela, posição comum na câmera Vertical).
        if (matchState === 'PLAYING') drawChargeBar();
        if (typeof drawStadiumIntroOverlay === 'function') drawStadiumIntroOverlay();
        drawReplayOverlay();
        drawVarOverlay();
    }
}

// ======================================================
// MENU PRINCIPAL V2 — vitrine do jogador + configurações
// ======================================================
// À direita, um jogador grande do próprio jogo troca de camisa a cada 30
// segundos (uniformes reais de seleções/clubes do jogo, com nome e overall).
// À esquerda, além de iniciar/campeonatos, opções que funcionam de verdade:
// dificuldade (inteligência da CPU), duração de cada tempo, som, ajuda e
// rever o trailer. Tudo persistido em localStorage.
const MENU_SHOWCASE_TEAMS = [
    ['brazil', 'SELEÇÃO'], ['flamengo', 'CLUBE'], ['argentina', 'SELEÇÃO'],
    ['palmeiras', 'CLUBE'], ['france', 'SELEÇÃO'], ['corinthians', 'CLUBE'],
    ['spain', 'SELEÇÃO'], ['fluminense', 'CLUBE'], ['germany', 'SELEÇÃO'],
    ['bocajuniors', 'CLUBE'], ['portugal', 'SELEÇÃO'], ['saopaulo', 'CLUBE'],
    ['england', 'SELEÇÃO'], ['riverplate', 'CLUBE'], ['netherlands', 'SELEÇÃO'],
    ['santos', 'CLUBE']
].filter(([id]) => teamsData[id]);
const MENU_SHOWCASE_SECONDS = 30;
let menuShowcaseIndex = 0;
let menuShowcaseElapsed = 0;

function renderMenuShowcase() {
    const wrap = document.getElementById('menu-showcase-player');
    if (!wrap || MENU_SHOWCASE_TEAMS.length === 0) return;
    const [id, kind] = MENU_SHOWCASE_TEAMS[menuShowcaseIndex % MENU_SHOWCASE_TEAMS.length];
    const team = teamsData[id];
    wrap.innerHTML = spriteSvgForTeam(team);
    wrap.classList.remove('swap');
    void wrap.offsetWidth; // reinicia a animação de troca
    wrap.classList.add('swap');
    document.getElementById('menu-showcase-team').textContent = team.name;
    document.getElementById('menu-showcase-meta').textContent = `${kind} · OVR ${team.overall}`;
    const card = document.querySelector('.menu-showcase');
    if (card) card.style.boxShadow = `7px 7px 0 #000, 0 0 34px ${team.shirt}55`;
}
function nextMenuShowcase() {
    menuShowcaseIndex = (menuShowcaseIndex + 1) % MENU_SHOWCASE_TEAMS.length;
    menuShowcaseElapsed = 0;
    renderMenuShowcase();
}
setInterval(() => {
    const menu = document.getElementById('main-menu');
    if (!menu || menu.style.display === 'none') return;
    menuShowcaseElapsed += 0.25;
    const fill = document.getElementById('menu-showcase-progress-fill');
    if (fill) fill.style.width = Math.min(100, (menuShowcaseElapsed / MENU_SHOWCASE_SECONDS) * 100) + '%';
    if (menuShowcaseElapsed >= MENU_SHOWCASE_SECONDS) nextMenuShowcase();
}, 250);
const menuShowcaseEl = document.getElementById('menu-showcase-player');
if (menuShowcaseEl) menuShowcaseEl.addEventListener('click', nextMenuShowcase);

const MENU_DURATION_OPTIONS = [60, 120, 180, 300];
function refreshMenuSettings() {
    const diffEl = document.getElementById('menu-difficulty-value');
    if (diffEl) diffEl.textContent = DIFFICULTY_LEVELS[currentDifficulty].label;
    const durEl = document.getElementById('menu-duration-value');
    if (durEl) durEl.textContent = `${HALF_DURATION / 60} MIN / TEMPO`;
    const soundEl = document.getElementById('menu-sound-value');
    if (soundEl) soundEl.textContent = GAME_SETTINGS.sound ? 'LIGADO' : 'DESLIGADO';
}
function applySoundSetting() {
    audioManager.setMuted(!GAME_SETTINGS.sound);
    refreshMenuSettings();
}
const btnMenuDifficulty = document.getElementById('btn-menu-difficulty');
if (btnMenuDifficulty) btnMenuDifficulty.addEventListener('click', () => {
    const order = ['FACIL', 'MEDIO', 'DIFICIL', 'SUPER'];
    currentDifficulty = order[(order.indexOf(currentDifficulty) + 1) % order.length];
    GAME_SETTINGS.difficulty = currentDifficulty;
    saveGameSettings(); refreshMenuSettings();
});
const btnMenuDuration = document.getElementById('btn-menu-duration');
if (btnMenuDuration) btnMenuDuration.addEventListener('click', () => {
    const i = MENU_DURATION_OPTIONS.indexOf(HALF_DURATION);
    HALF_DURATION = MENU_DURATION_OPTIONS[(i + 1) % MENU_DURATION_OPTIONS.length];
    GAME_SETTINGS.halfDuration = HALF_DURATION;
    saveGameSettings(); refreshMenuSettings();
});
const btnMenuSound = document.getElementById('btn-menu-sound');
if (btnMenuSound) btnMenuSound.addEventListener('click', () => {
    GAME_SETTINGS.sound = !GAME_SETTINGS.sound;
    saveGameSettings(); applySoundSetting();
    if (GAME_SETTINGS.sound) playMenuMusic();
});
const btnMenuControls = document.getElementById('btn-menu-controls');
if (btnMenuControls) btnMenuControls.addEventListener('click', () => {
    document.getElementById('main-menu').style.display = 'none';
    document.getElementById('controls-help').style.display = 'flex';
});
const btnControlsBack = document.getElementById('btn-controls-back');
if (btnControlsBack) btnControlsBack.addEventListener('click', () => {
    document.getElementById('controls-help').style.display = 'none';
    document.getElementById('main-menu').style.display = 'flex';
});
const btnMenuTrailer = document.getElementById('btn-menu-trailer');
if (btnMenuTrailer) btnMenuTrailer.addEventListener('click', () => {
    document.getElementById('main-menu').style.display = 'none';
    if (typeof restartTrailer === 'function') restartTrailer();
});
renderMenuShowcase();
refreshMenuSettings();
applySoundSetting();
