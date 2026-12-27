// ======================================================
// BOLA
// ======================================================
const ball = {
    x: FIELD_MID_X, y: FIELD_MID_Y, z: 0,
    vx: 0, vy: 0, vz: 0,
    radius: 6, friction: 0.980, gravity: 0.55,
    isSupercharged: false, trail: [], rotation: 0,
    owner: null,
    intendedReceiver: null,
    gkHands: false,
    gkHoldTimer: 0,      // quadros restantes p/ o goleiro repor a bola (watchdog)
    lastKickPlayer: null, // autor provável do gol p/ apresentação estilo 96
    kickoffIdleTimer: 0, // saída de bola humana parada: repõe sozinha após ~6s

    update() {
        if (isGoalScored) return;

        if (this.owner) {
            const off = 15 * persp(this.owner.y);
            this.x = this.owner.x + this.owner.facingX * off;
            this.y = this.owner.y + this.owner.facingY * off + 6;
            this.z = 0; this.vx = 0; this.vy = 0; this.vz = 0;
            this.isSupercharged = false;
        } else {
            this.vx *= this.friction; this.vy *= this.friction;
            this.x += this.vx; this.y += this.vy;

            if (this.z > 0 || this.vz !== 0) {
                this.z += this.vz;
                this.vz -= this.gravity;
                if (this.z <= 0) { this.z = 0; this.vz *= -0.35; if (Math.abs(this.vz) < 1.5) this.vz = 0; }
            }
            if (Math.abs(this.vx) < 3 && Math.abs(this.vy) < 3) this.isSupercharged = false;
        }

        this.rotation += Math.hypot(this.vx, this.vy) * 0.05;

        if (this.isSupercharged || Math.hypot(this.vx, this.vy) > 4) {
            this.trail.push({ x: this.x, y: this.y, z: this.z });
            if (this.trail.length > 10) this.trail.shift();
        } else if (this.trail.length > 0) this.trail.shift();

        if (this.y < FIELD_TOP + 4) { this.y = FIELD_TOP + 4; this.vy *= -0.75; }
        if (this.y > FIELD_BOTTOM - 4) { this.y = FIELD_BOTTOM - 4; this.vy *= -0.75; }

        const nearPost = Math.abs(this.y - GOAL_TOP) < 20 || Math.abs(this.y - GOAL_BOTTOM) < 20;
        const nearBar = this.y > GOAL_TOP && this.y < GOAL_BOTTOM && this.z >= 34 && this.z < 54;
        const hitWoodwork = (nearPost || nearBar) && Math.abs(this.vx) > 4.5;
        if (this.x < FIELD_LEFT + 6) {
            if (this.y > GOAL_TOP && this.y < GOAL_BOTTOM && this.z < 40) {
                // Quem defende a ESQUERDA sofreu o gol; o outro time marca.
                if (this.x < FIELD_LEFT - 6 && !isGoalScored) registerGoal(teamDefendingLeft === 1 ? 2 : 1, 'left');
            } else {
                if (hitWoodwork && matchState === 'PLAYING') {
                    if (typeof audioManager !== 'undefined') audioManager.playEffect('post', 0.95);
                    if (typeof stadiumReaction === 'function') stadiumReaction('ooh', 0);
                }
                this.x = FIELD_LEFT + 6; this.vx *= -0.75;
            }
        } else if (this.x > FIELD_RIGHT - 6) {
            if (this.y > GOAL_TOP && this.y < GOAL_BOTTOM && this.z < 40) {
                // Quem defende a DIREITA sofreu o gol; o outro time marca.
                if (this.x > FIELD_RIGHT + 6 && !isGoalScored) registerGoal(teamDefendingLeft === 1 ? 1 : 2, 'right');
            } else {
                if (hitWoodwork && matchState === 'PLAYING') {
                    if (typeof audioManager !== 'undefined') audioManager.playEffect('post', 0.95);
                    if (typeof stadiumReaction === 'function') stadiumReaction('ooh', 0);
                }
                this.x = FIELD_RIGHT - 6; this.vx *= -0.75;
            }
        }
    },

    draw(ctx) {
        // Posição projetada pela câmera diagonal; altura (z) sobe na vertical
        // da tela e a sombra fica no ponto projetado do gramado, como no
        // Futebol 96 (a distância bola-sombra mostra a altura).
        const s = persp(this.y) * actorViewScale();
        const sp = worldToScreen(this.x, this.y);
        const drawX = sp.x, drawY = sp.y - this.z * actorViewScale();
        const r = this.radius * s;

        const shadowScale = clamp(1 - this.z / 140, 0.25, 1);
        ctx.fillStyle = `rgba(0,0,0,${0.35 * shadowScale})`;
        ctx.beginPath();
        ctx.ellipse(sp.x, sp.y + 4 * s, r * 1.2 * shadowScale, r * 0.55 * shadowScale, 0, 0, Math.PI * 2);
        ctx.fill();

        if (this.isSupercharged) {
            this.trail.forEach((pos, i) => {
                const tp = worldToScreen(pos.x, pos.y);
                ctx.globalAlpha = (i / this.trail.length) * 0.7;
                ctx.fillStyle = '#FFFFFF';
                ctx.beginPath(); ctx.arc(tp.x, tp.y - pos.z * actorViewScale(), r * 0.5, 0, Math.PI * 2); ctx.fill();
            });
            ctx.globalAlpha = 1;
        }

        const grad = ctx.createRadialGradient(drawX - r * 0.35, drawY - r * 0.35, r * 0.1, drawX, drawY, r);
        grad.addColorStop(0, this.isSupercharged ? '#ffffff' : '#f5f5f5');
        grad.addColorStop(1, this.isSupercharged ? '#dcdcdc' : '#b8b8b8');
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.arc(drawX, drawY, r, 0, Math.PI * 2); ctx.fill();

        ctx.save();
        ctx.beginPath(); ctx.arc(drawX, drawY, r, 0, Math.PI * 2); ctx.clip();
        ctx.translate(drawX, drawY); ctx.rotate(this.rotation);
        ctx.fillStyle = '#222';
        for (let i = 0; i < 5; i++) {
            const a = (i / 5) * Math.PI * 2;
            ctx.beginPath();
            ctx.ellipse(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, r * 0.3, r * 0.22, a, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();

        if (this.isSupercharged) {
            ctx.strokeStyle = 'rgba(255,255,255,0.6)';
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(drawX, drawY, r + 3, 0, Math.PI * 2); ctx.stroke();
        }
    }
};

function registerGoal(scoringTeam, side) {
    // Gol de lance milimétrico: o VAR checa antes de o gol contar.
    if (typeof interceptGoalForVar === 'function' && interceptGoalForVar(scoringTeam, side)) return;
    isGoalScored = true;
    ball.owner = null;
    screenShake = 14;
    celebrationTeamId = scoringTeam;

    if (scoringTeam === 1) { scoreMyTeam++; matchMessage = `GOOOOAL! ${myTeamData.name}!`; }
    else { scoreOppTeam++; matchMessage = `GOOOOAL! ${oppTeamData.name}!`; }
    messageTimer = 150;
    lastGoalTeam = scoringTeam; lastGoalTimer = 240; // placar destaca quem fez o gol

    // Posiciona os jogadores do time que marcou em roda de comemoração e solta
    // o confete — animação definida em animacao.js (celebrateGoal), reaproveitada
    // tanto numa partida de verdade quanto no trailer do jogo.
    const celebX = side === 'left' ? FIELD_LEFT + 170 : FIELD_RIGHT - 170;
    const celebY = clamp(ball.y, FIELD_TOP + 110, FIELD_BOTTOM - 110);
    celebrateGoal(allPlayers, scoringTeam, celebX, celebY);
    // Corte lateral GOOL + explosão da torcida/rede (só partida real;
    // no trailer a comemoração em campo continua como antes).
    if (matchState === 'PLAYING' && typeof startGoalPresentation === 'function') {
        startGoalPresentation(scoringTeam, side);
    }

    // O time que sofreu o gol é quem repõe a bola em jogo.
    kickoffTeam = scoringTeam === 1 ? 2 : 1;

    // Reposição por timer de quadros (não setTimeout): pausar durante a
    // comemoração não pode cancelar a saída de bola. O step() da partida
    // decrementa goalResetTimer e sempre volta ao meio-campo. No trailer
    // (matchState != PLAYING) não há reposição: a cena cuida de si.
    // Replay do gol antes da saída de bola (comemoração curta + replay
    // pulável); scheduleGoalReplay arma o goalResetTimer ao terminar.
    // No trailer não agenda nada e a cena cuida de si.
    scheduleGoalReplay();
}

function assignBallOwner(player) {
    // Impedimento: quem estava impedido no passe não fica com a bola.
    if (typeof handleOffsideTouch === 'function' && handleOffsideTouch(player)) return;
    // Goleiro que pega chute/bola solta fica com ela NAS MÃOS; se recebeu
    // passe de companheiro, é posse no pé. Com a bola nas mãos, adversário
    // não pode ficar dentro da grande área (regra em player.js).
    ball.gkHands = player.role === 'GK' && ball.intendedReceiver !== player;
    ball.owner = player;
    ball.intendedReceiver = null;
    globalPossession = player.teamId;
    // Jogadores com DRI mais alto seguram a bola com mais confiança antes de
    // decidir a jogada. O tempo é generoso de propósito: é ele que dá ao
    // time a chance de subir junto e oferecer opção de passe. (Antes eram
    // ~0,5s e o portador era forçado a se livrar da bola quase ao recebê-la.)
    const dri = (player.attrs && player.attrs.DRI) || 55;
    const pas = (player.attrs && player.attrs.PAS) || 60;
    player.dribbleTimer = Math.round(45 + (dri / 99) * 75 + Math.random() * 25);
    // Tempo de reação da CPU ao receber a bola, conforme a inteligência do
    // nível (humano e CPU vs CPU mantêm o padrão).
    const react = (typeof cpuDifficultyFor === 'function') ? cpuDifficultyFor(player).reactionFrames : 16;
    player.decisionCooldown = ball.gkHands ? Math.max(28, react + 22) : Math.max(5, react);
    // Contra sufoco alto, quem recebe no próprio campo decide de primeira:
    // PAS alto vira qualidade real para sair da pressão, não só enfeite.
    if (typeof effectiveTactics === 'function') {
        const oppTac = effectiveTactics(player.teamId === 1 ? 2 : 1);
        const ownHalf = (player.x - FIELD_MID_X) * player.attackDir < 0;
        if (oppTac.press >= 72 && ownHalf) {
            if (ball.gkHands) {
                player.decisionCooldown = Math.min(player.decisionCooldown, 16);
            } else {
                player.dribbleTimer = Math.round(player.dribbleTimer * (pas >= 76 ? 0.38 : 0.55));
                player.decisionCooldown = clamp(
                    Math.round(react * (pas >= 76 ? 0.30 : 0.48)), 3, 12);
            }
        }
    }
    // Watchdog do goleiro: com a bola nas mãos repõe em até ~4s; com a bola
    // no pé (recebeu passe), até ~6s. Vale p/ CPU e p/ goleiro humano, que
    // antes ficava segurando a bola para sempre se ninguém apertasse tecla.
    ball.gkHoldTimer = player.role === 'GK' ? (ball.gkHands ? 240 : 360) : 0;
    ball.kickoffIdleTimer = 0;
}
