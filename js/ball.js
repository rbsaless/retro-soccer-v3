// ======================================================
// BOLA
// ======================================================
const ball = {
    x: FIELD_MID_X, y: FIELD_MID_Y, z: 0,
    vx: 0, vy: 0, vz: 0,
    radius: 6, friction: 0.980, airDrag: 0.9965, gravity: 0.34,
    isSupercharged: false, trail: [], rotation: 0,
    owner: null,
    intendedReceiver: null,
    gkHands: false,
    gkHoldTimer: 0,      // quadros restantes p/ o goleiro repor a bola (watchdog)
    lastKickPlayer: null, // autor provável do gol p/ apresentação estilo 96
    lastTouchPlayer: null, // último toque p/ lateral/tiro de meta/escanteio
    lastTouchTeam: 0,
    shotInfo: null,       // chute em andamento (força, alvo, altura) p/ defesa do goleiro
    crossInfo: null,      // cruzamento em andamento (disputa aérea/cabeceio)
    headerCooldown: 0,    // evita cabeceios repetidos no mesmo lance
    woodworkCooldown: 0,
    kickoffIdleTimer: 0, // saída de bola humana parada: repõe sozinha após ~6s

    update() {
        if (isGoalScored) return;
        if (typeof restartState !== 'undefined' && restartState) return;
        if (this.woodworkCooldown > 0) this.woodworkCooldown--;
        if (this.headerCooldown > 0) this.headerCooldown--;

        const prevX = this.x, prevY = this.y, prevZ = this.z;
        if (this.owner) {
            const off = 15 * persp(this.owner.y);
            this.x = this.owner.x + this.owner.facingX * off;
            this.y = this.owner.y + this.owner.facingY * off + 6;
            this.z = 0; this.vx = 0; this.vy = 0; this.vz = 0;
            this.isSupercharged = false;
            if (typeof noteBallTouch === 'function') noteBallTouch(this.owner, 'dribble');
        } else {
            // Fisica do voo: no ar so resistencia leve (a bola mantem a
            // velocidade e a parabola fica esticada/coerente); o atrito
            // forte do gramado so vale rolando no chao. Antes o atrito do
            // chao era aplicado no ar e a bola despencava artificialmente.
            const airborne = this.z > 0 || this.vz > 0;
            const drag = airborne ? this.airDrag : this.friction;
            this.vx *= drag; this.vy *= drag;
            this.x += this.vx; this.y += this.vy;

            if (airborne) {
                this.vz -= this.gravity;
                this.z += this.vz;
                if (this.z <= 0) {
                    this.z = 0;
                    // Quique: perde energia vertical e horizontal, sem
                    // quiques eternos; impacto fraco vira rolamento.
                    this.vz = Math.abs(this.vz) > 1.6 ? -this.vz * 0.42 : 0;
                    this.vx *= 0.82; this.vy *= 0.82;
                }
            }
            if (Math.abs(this.vx) < 3 && Math.abs(this.vy) < 3) this.isSupercharged = false;
        }

        this.rotation += Math.hypot(this.vx, this.vy) * 0.05;
        if (this.isSupercharged || Math.hypot(this.vx, this.vy) > 4) {
            this.trail.push({ x: this.x, y: this.y, z: this.z });
            if (this.trail.length > 10) this.trail.shift();
        } else if (this.trail.length > 0) this.trail.shift();

        // Fora da partida (trailer/menu) mantém o comportamento antigo de
        // contenção; em jogo, a bola sai de verdade e gera o reinício certo.
        if (matchState !== 'PLAYING') {
            if (this.y < FIELD_TOP + 4) { this.y = FIELD_TOP + 4; this.vy *= -0.75; }
            if (this.y > FIELD_BOTTOM - 4) { this.y = FIELD_BOTTOM - 4; this.vy *= -0.75; }
            const trailerGoal = this.y > GOAL_TOP && this.y < GOAL_BOTTOM && this.z < GOAL_CROSSBAR_Z;
            if (this.x < FIELD_LEFT + 6) {
                if (trailerGoal) {
                    if (this.x < FIELD_LEFT - 6 && !isGoalScored) registerGoal(teamDefendingLeft === 1 ? 2 : 1, 'left');
                } else { this.x = FIELD_LEFT + 6; this.vx *= -0.75; }
            } else if (this.x > FIELD_RIGHT - 6) {
                if (trailerGoal) {
                    if (this.x > FIELD_RIGHT + 6 && !isGoalScored) registerGoal(teamDefendingLeft === 1 ? 1 : 2, 'right');
                } else { this.x = FIELD_RIGHT - 6; this.vx *= -0.75; }
            }
            return;
        }

        // Cruzamentos neste quadro. Usa a fração do segmento para decidir
        // qual linha foi cruzada primeiro (importa perto do canto) e onde a
        // bola estava em y/z ao cruzar a linha de fundo.
        const crossings = [];
        const addCrossing = (kind, line, from, to) => {
            const denom = to - from;
            if (!denom) return;
            const t = (line - from) / denom;
            if (t >= 0 && t <= 1) crossings.push({ kind, line, t });
        };
        if (prevY >= FIELD_TOP - this.radius && this.y < FIELD_TOP - this.radius) {
            addCrossing('THROW_IN', FIELD_TOP - this.radius, prevY, this.y);
        }
        if (prevY <= FIELD_BOTTOM + this.radius && this.y > FIELD_BOTTOM + this.radius) {
            addCrossing('THROW_IN', FIELD_BOTTOM + this.radius, prevY, this.y);
        }
        if (prevX >= FIELD_LEFT - this.radius && this.x < FIELD_LEFT - this.radius) {
            addCrossing('END_LEFT', FIELD_LEFT - this.radius, prevX, this.x);
        }
        if (prevX <= FIELD_RIGHT + this.radius && this.x > FIELD_RIGHT + this.radius) {
            addCrossing('END_RIGHT', FIELD_RIGHT + this.radius, prevX, this.x);
        }
        crossings.sort((a, b) => a.t - b.t);
        const crossing = crossings[0];
        if (!crossing) return;

        const crossX = lerp(prevX, this.x, crossing.t);
        const crossY = lerp(prevY, this.y, crossing.t);
        const crossZ = Math.max(0, lerp(prevZ, this.z, crossing.t));
        const lastTeam = this.lastTouchTeam || (this.owner ? this.owner.teamId : globalPossession) || 1;
        const otherTeam = lastTeam === 1 ? 2 : 1;

        if (crossing.kind === 'THROW_IN') {
            if (typeof startRestart === 'function') {
                startRestart('THROW_IN', otherTeam, crossX, crossing.line, 'sideline');
            }
            return;
        }

        const leftGoal = crossing.kind === 'END_LEFT';
        const defendingTeam = leftGoal ? teamDefendingLeft : (teamDefendingLeft === 1 ? 2 : 1);
        const attackingTeam = defendingTeam === 1 ? 2 : 1;
        const betweenPosts = crossY > GOAL_TOP + 2 && crossY < GOAL_BOTTOM - 2;
        const underBar = crossZ < GOAL_CROSSBAR_Z;

        // Trave/travessão: rebate para dentro e o lance continua, sem trocar
        // o último toque (se sair depois, vale o toque anterior à trave).
        const nearPost = Math.abs(crossY - GOAL_TOP) <= 9 || Math.abs(crossY - GOAL_BOTTOM) <= 9;
        const nearBar = betweenPosts && Math.abs(crossZ - GOAL_CROSSBAR_Z) <= 7;
        if ((nearPost && crossZ < GOAL_CROSSBAR_Z + 8) || nearBar) {
            if (this.woodworkCooldown <= 0) {
                this.woodworkCooldown = 24;
                this.x = leftGoal ? FIELD_LEFT + 10 : FIELD_RIGHT - 10;
                this.y = clamp(crossY, FIELD_TOP + 12, FIELD_BOTTOM - 12);
                this.z = Math.max(0, crossZ - 3);
                this.vx = Math.abs(this.vx) * 0.68 * (leftGoal ? 1 : -1);
                this.vy += (crossY <= FIELD_MID_Y ? -1 : 1) * (nearPost ? 2.4 : 0.8);
                this.vz = Math.min(this.vz, 1.2);
                this.isSupercharged = false;
                if (typeof audioManager !== 'undefined') audioManager.playEffect('post', 0.95);
                if (typeof stadiumReaction === 'function') stadiumReaction('ooh', attackingTeam);
            }
            return;
        }

        if (betweenPosts && underBar) {
            // Gol tem prioridade sobre qualquer saída. A bola entra na rede
            // antes de registrar, para a comemoração/replay continuarem iguais.
            this.x = leftGoal ? FIELD_LEFT - 18 : FIELD_RIGHT + 18;
            this.y = crossY;
            this.z = crossZ;
            this.vx = 0; this.vy = 0; this.vz = 0;
            registerGoal(attackingTeam, leftGoal ? 'left' : 'right');
            return;
        }

        // Linha de fundo fora do gol ou por cima: último toque da defesa =
        // escanteio para o ataque; último toque do ataque = tiro de meta.
        if (typeof startRestart === 'function') {
            if (lastTeam === defendingTeam) {
                startRestart('CORNER', attackingTeam, leftGoal ? FIELD_LEFT : FIELD_RIGHT, crossY, 'endline');
            } else {
                startRestart('GOAL_KICK', defendingTeam, leftGoal ? FIELD_LEFT : FIELD_RIGHT, crossY, 'endline');
            }
        }
    },

    draw(ctx) {
        // Posição projetada pela câmera diagonal; altura (z) sobe na vertical
        // da tela e a sombra fica no ponto projetado do gramado, como no
        // Futebol 96 (a distância bola-sombra mostra a altura).
        const s = perspAt(this.x, this.y) * actorViewScale();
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
    const celebX = side === 'left' ? FIELD_LEFT + 250 : FIELD_RIGHT - 250;
    const celebY = clamp(ball.y, FIELD_TOP + 150, FIELD_BOTTOM - 150);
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
    ball.shotInfo = null;
    ball.crossInfo = null;
    if (typeof noteBallTouch === 'function') noteBallTouch(player, 'capture');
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
