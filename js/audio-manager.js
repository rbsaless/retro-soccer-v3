(function () {
    const DEFAULT_TRACKS = {
        MENU: 'musicas/menu.mp3',
        WORLD_CUP: 'musicas/copa-do-mundo.mp3',
        BRASILEIRAO: 'musicas/campeonato-brasileiro.mp3',
        MATCH: 'musicas/crowd-match.mp3'
    };

    function createSilentAudio() {
        return {
            loop: false,
            volume: 0,
            currentTime: 0,
            paused: true,
            preload: 'auto',
            play() { return Promise.resolve(); },
            pause() {},
            load() {},
            addEventListener() {},
            removeEventListener() {}
        };
    }

    class AudioManager {
        constructor(trackMap = DEFAULT_TRACKS) {
            this.trackMap = { ...DEFAULT_TRACKS, ...trackMap };
            this.audioByTrack = {};
            this.currentTrack = null;
            this.currentAudio = null;
            this.menuPlaylist = ['MENU'];
            this.menuIndex = 0;
            this.muted = false;
            this.volumeScale = 1;
            this.baseVolumes = {};

            // Ambiente sonoro procedural (WebAudio): nenhum sample de
            // terceiros. A multidão é ruído filtrado gerado em tempo real;
            // apito/chute/trave/rede/reações são sintetizados aqui mesmo.
            this.audioContext = null;
            this.masterGain = null;
            this.noiseBuffer = null;
            this.crowdNodes = null;
            this.crowdIntensity = 0.25;
            this.crowdActive = false;
            this.lastEffectAt = {};

            Object.entries(this.trackMap).forEach(([name, path]) => {
                const audio = new Audio(path);
                const isMenuTrack = this.menuPlaylist.includes(name);
                audio.loop = !isMenuTrack;
                this.baseVolumes[name] = name === 'MATCH' ? 0.42 : 0.32;
                audio.volume = this.baseVolumes[name];
                audio.preload = 'auto';
                audio.addEventListener('ended', () => {
                    if (this.currentTrack === name && isMenuTrack) {
                        this.nextMenuTrack();
                    }
                });
                this.audioByTrack[name] = audio;
            });
        }

        applyVolume() {
            Object.entries(this.audioByTrack).forEach(([name, audio]) => {
                audio.muted = this.muted;
                audio.volume = (this.baseVolumes[name] || 0.32) * this.volumeScale;
            });
            if (this.masterGain && this.audioContext) {
                const target = this.muted ? 0 : this.volumeScale;
                this.masterGain.gain.setTargetAtTime(target, this.audioContext.currentTime, 0.03);
            }
        }

        // Cria/retoma o AudioContext. Só deve soar depois de um gesto do
        // usuário (clique/tecla); se o navegador bloquear, falha em silêncio
        // e uma próxima interação tenta de novo.
        unlock() {
            const ctx = this.ensureAudioContext();
            if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
            if (this.crowdActive) this.startCrowdAmbience();
            return !!ctx;
        }

        ensureAudioContext() {
            if (this.audioContext) return this.audioContext;
            try {
                const AudioContextClass = window.AudioContext || window.webkitAudioContext;
                if (!AudioContextClass) return null;
                const ctx = new AudioContextClass();
                const master = ctx.createGain();
                master.gain.value = this.muted ? 0 : this.volumeScale;
                const compressor = ctx.createDynamicsCompressor();
                compressor.threshold.value = -18;
                compressor.knee.value = 24;
                compressor.ratio.value = 6;
                compressor.attack.value = 0.004;
                compressor.release.value = 0.18;
                master.connect(compressor);
                compressor.connect(ctx.destination);

                // Ruído rosado aproximado: base da multidão e dos impactos.
                const length = ctx.sampleRate * 3;
                const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
                const data = buffer.getChannelData(0);
                let pink = 0;
                for (let i = 0; i < length; i++) {
                    const white = Math.random() * 2 - 1;
                    pink = pink * 0.965 + white * 0.035;
                    data[i] = pink * 3.2 + white * 0.16;
                }
                this.audioContext = ctx;
                this.masterGain = master;
                this.noiseBuffer = buffer;
                return ctx;
            } catch (e) {
                return null;
            }
        }

        startCrowdAmbience() {
            this.crowdActive = true;
            const ctx = this.ensureAudioContext();
            if (!ctx || this.crowdNodes) return;
            if (ctx.state === 'suspended') ctx.resume().catch(() => {});
            try {
                const makeLayer = (rate, frequency, q, gainValue) => {
                    const source = ctx.createBufferSource();
                    source.buffer = this.noiseBuffer;
                    source.loop = true;
                    source.playbackRate.value = rate;
                    const filter = ctx.createBiquadFilter();
                    filter.type = 'bandpass';
                    filter.frequency.value = frequency;
                    filter.Q.value = q;
                    const gain = ctx.createGain();
                    gain.gain.value = gainValue;
                    source.connect(filter);
                    filter.connect(gain);
                    gain.connect(this.masterGain);
                    source.start();
                    return { source, filter, gain };
                };
                const low = makeLayer(0.82, 520, 0.55, 0.05);
                const high = makeLayer(1.17, 1250, 0.42, 0.018);
                // Respiração lenta da arquibancada, sem loop perceptível.
                const lfo = ctx.createOscillator();
                const lfoGain = ctx.createGain();
                lfo.frequency.value = 0.13;
                lfoGain.gain.value = 0.012;
                lfo.connect(lfoGain);
                lfoGain.connect(low.gain.gain);
                lfo.start();
                this.crowdNodes = { low, high, lfo };
                this.setCrowdIntensity(this.crowdIntensity, true);
            } catch (e) {
                this.crowdNodes = null;
            }
        }

        stopCrowdAmbience() {
            this.crowdActive = false;
            if (!this.crowdNodes) return;
            const nodes = this.crowdNodes;
            this.crowdNodes = null;
            try {
                const now = this.audioContext.currentTime;
                [nodes.low.gain, nodes.high.gain].forEach(gain => {
                    gain.gain.cancelScheduledValues(now);
                    gain.gain.setTargetAtTime(0, now, 0.08);
                });
                setTimeout(() => {
                    try { nodes.low.source.stop(); } catch (e) {}
                    try { nodes.high.source.stop(); } catch (e) {}
                    try { nodes.lfo.stop(); } catch (e) {}
                }, 350);
            } catch (e) {}
        }

        setCrowdIntensity(value, immediate) {
            this.crowdIntensity = Math.max(0, Math.min(1, Number(value) || 0));
            if (!this.crowdNodes || !this.audioContext) return;
            const t = this.audioContext.currentTime;
            const timeConstant = immediate ? 0.03 : 0.22;
            const level = Math.pow(this.crowdIntensity, 1.35);
            this.crowdNodes.low.gain.gain.setTargetAtTime(0.018 + level * 0.13, t, timeConstant);
            this.crowdNodes.high.gain.gain.setTargetAtTime(0.004 + level * 0.055, t, timeConstant);
            this.crowdNodes.low.filter.frequency.setTargetAtTime(460 + this.crowdIntensity * 520, t, timeConstant);
            this.crowdNodes.high.filter.frequency.setTargetAtTime(1050 + this.crowdIntensity * 850, t, timeConstant);
        }

        noiseBurst({ duration = 0.4, gain = 0.12, type = 'bandpass', frequency = 900, endFrequency = null, q = 0.7, attack = 0.02 } = {}) {
            const ctx = this.ensureAudioContext();
            if (!ctx || this.muted) return;
            if (ctx.state === 'suspended') ctx.resume().catch(() => {});
            const now = ctx.currentTime;
            const source = ctx.createBufferSource();
            source.buffer = this.noiseBuffer;
            source.playbackRate.value = 0.9 + Math.random() * 0.25;
            const filter = ctx.createBiquadFilter();
            filter.type = type;
            filter.frequency.setValueAtTime(frequency, now);
            if (endFrequency) filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFrequency), now + duration);
            filter.Q.value = q;
            const envelope = ctx.createGain();
            envelope.gain.setValueAtTime(0.0001, now);
            envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), now + Math.min(attack, duration * 0.45));
            envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
            source.connect(filter);
            filter.connect(envelope);
            envelope.connect(this.masterGain);
            source.start(now, Math.random() * 1.5);
            source.stop(now + duration + 0.05);
        }

        tone({ frequency = 440, endFrequency = null, duration = 0.25, gain = 0.06, type = 'sine', delay = 0, attack = 0.01 } = {}) {
            const ctx = this.ensureAudioContext();
            if (!ctx || this.muted) return;
            if (ctx.state === 'suspended') ctx.resume().catch(() => {});
            const now = ctx.currentTime + delay;
            const osc = ctx.createOscillator();
            const envelope = ctx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(frequency, now);
            if (endFrequency) osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFrequency), now + duration);
            envelope.gain.setValueAtTime(0.0001, now);
            envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), now + Math.min(attack, duration * 0.4));
            envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
            osc.connect(envelope);
            envelope.connect(this.masterGain);
            osc.start(now);
            osc.stop(now + duration + 0.05);
        }

        // Efeitos originais do ambiente 96. `strength` vai de 0 a 1.
        playEffect(name, strength) {
            if (this.muted) return;
            const power = Math.max(0, Math.min(1, strength == null ? 0.7 : strength));
            const nowMs = Date.now();
            const minGap = name === 'kick' ? 55 : name === 'whistle' ? 260 : 90;
            if (nowMs - (this.lastEffectAt[name] || 0) < minGap) return;
            this.lastEffectAt[name] = nowMs;
            try {
                if (name === 'whistle') {
                    // Apito com tremolo rápido, sem sample.
                    for (let i = 0; i < 5; i++) {
                        this.tone({ frequency: 2320, duration: 0.055, gain: 0.035 + power * 0.035, type: 'square', delay: i * 0.062, attack: 0.004 });
                    }
                    this.noiseBurst({ duration: 0.32, gain: 0.018 + power * 0.02, type: 'highpass', frequency: 2600, attack: 0.01 });
                } else if (name === 'kick') {
                    this.tone({ frequency: 125 + power * 45, endFrequency: 52, duration: 0.13, gain: 0.05 + power * 0.11, type: 'sine', attack: 0.003 });
                    this.noiseBurst({ duration: 0.09, gain: 0.025 + power * 0.07, type: 'lowpass', frequency: 900, endFrequency: 240, attack: 0.002 });
                } else if (name === 'post') {
                    [1180, 1760, 2630].forEach((frequency, i) => {
                        this.tone({ frequency, duration: 0.55 - i * 0.09, gain: 0.055 / (i + 1), type: 'sine', attack: 0.002 });
                    });
                    this.noiseBurst({ duration: 0.7, gain: 0.09, frequency: 850, endFrequency: 520, attack: 0.08 });
                } else if (name === 'net') {
                    this.noiseBurst({ duration: 0.42, gain: 0.075, type: 'highpass', frequency: 1500, endFrequency: 2800, attack: 0.015 });
                } else if (name === 'goal') {
                    this.noiseBurst({ duration: 3.1, gain: 0.34, frequency: 760, endFrequency: 1250, q: 0.38, attack: 0.12 });
                    this.noiseBurst({ duration: 2.2, gain: 0.16, type: 'highpass', frequency: 1700, endFrequency: 2600, attack: 0.2 });
                    for (let i = 0; i < 7; i++) {
                        this.tone({ frequency: 1750 + Math.random() * 900, duration: 0.16, gain: 0.012, type: 'sine', delay: 0.25 + i * 0.22, attack: 0.02 });
                    }
                } else if (name === 'boo') {
                    this.noiseBurst({ duration: 1.45, gain: 0.17, frequency: 620, endFrequency: 360, q: 0.55, attack: 0.12 });
                    [196, 185, 174].forEach((frequency, i) => {
                        this.tone({ frequency, endFrequency: frequency * 0.88, duration: 0.85, gain: 0.018, type: 'sawtooth', delay: i * 0.16, attack: 0.09 });
                    });
                } else if (name === 'ooh') {
                    this.noiseBurst({ duration: 0.95, gain: 0.14, frequency: 980, endFrequency: 610, q: 0.65, attack: 0.09 });
                } else if (name === 'save') {
                    this.noiseBurst({ duration: 1.25, gain: 0.2, frequency: 820, endFrequency: 1180, q: 0.45, attack: 0.07 });
                } else if (name === 'suspense') {
                    this.noiseBurst({ duration: 1.6, gain: 0.045, frequency: 540, endFrequency: 430, q: 0.8, attack: 0.25 });
                    [0, 0.48, 0.96].forEach(delay => {
                        this.tone({ frequency: 82, endFrequency: 58, duration: 0.22, gain: 0.045, type: 'sine', delay, attack: 0.01 });
                    });
                } else if (name === 'entrance') {
                    // Fanfarra curta e original, em timbre sintético de metais.
                    const notes = [261.63, 329.63, 392, 523.25, 392, 523.25];
                    notes.forEach((frequency, i) => {
                        this.tone({ frequency, duration: i === notes.length - 1 ? 0.72 : 0.24, gain: 0.035, type: 'sawtooth', delay: i * 0.19, attack: 0.025 });
                        this.tone({ frequency: frequency / 2, duration: i === notes.length - 1 ? 0.72 : 0.24, gain: 0.025, type: 'triangle', delay: i * 0.19, attack: 0.025 });
                    });
                    this.noiseBurst({ duration: 1.7, gain: 0.13, frequency: 720, endFrequency: 1050, q: 0.42, attack: 0.18 });
                }
            } catch (e) {}
        }

        setMuted(muted) {
            this.muted = !!muted;
            this.applyVolume();
            if (this.muted && this.currentAudio) this.currentAudio.pause();
            else if (!this.muted && this.currentTrack === 'MATCH') this.startCrowdAmbience();
            else if (!this.muted && this.currentTrack) this.ensureStarted(this.currentTrack);
        }

        setVolumeScale(scale) {
            this.volumeScale = Math.max(0, Math.min(1, scale));
            this.applyVolume();
        }

        getAudio(trackName) {
            return this.audioByTrack[trackName] || createSilentAudio();
        }

        ensureStarted(trackName) {
            const audio = this.getAudio(trackName);
            if (!audio || !audio.play) return;
            audio.play().catch(() => {});
        }

        setMenuPlaylist(tracks) {
            if (!Array.isArray(tracks) || tracks.length === 0) return;
            this.menuPlaylist = tracks.filter(Boolean);
            this.menuIndex = Math.max(0, this.menuPlaylist.indexOf(this.currentTrack));
        }

        nextMenuTrack() {
            if (!this.menuPlaylist.length) return;
            const currentIndex = this.menuPlaylist.indexOf(this.currentTrack);
            const nextIndex = currentIndex >= 0 ? (currentIndex + 1) % this.menuPlaylist.length : 0;
            this.menuIndex = nextIndex;
            this.play(this.menuPlaylist[nextIndex]);
        }

        previousMenuTrack() {
            if (!this.menuPlaylist.length) return;
            const currentIndex = this.menuPlaylist.indexOf(this.currentTrack);
            const previousIndex = currentIndex >= 0 ? (currentIndex - 1 + this.menuPlaylist.length) % this.menuPlaylist.length : 0;
            this.menuIndex = previousIndex;
            this.play(this.menuPlaylist[previousIndex]);
        }

        play(trackName) {
            if (trackName === 'MATCH') return this.playMatch();
            this.stopCrowdAmbience();
            const audio = this.getAudio(trackName);
            if (!audio || typeof audio.play !== 'function') return;

            if (this.currentTrack === trackName && this.currentAudio === audio && !this.currentAudio.paused) {
                return;
            }

            if (this.currentAudio && this.currentAudio !== audio && !this.currentAudio.paused) {
                this.currentAudio.pause();
                this.currentAudio.currentTime = 0;
            }

            this.currentTrack = trackName;
            this.currentAudio = audio;
            if (audio.currentTime > 0 && !audio.paused) {
                audio.currentTime = 0;
            }
            audio.play().catch(() => {});
            if (this.menuPlaylist.includes(trackName)) {
                this.menuIndex = this.menuPlaylist.indexOf(trackName);
            }
        }

        playMenu() {
            if (!this.menuPlaylist.length) {
                this.play('MENU');
                return;
            }
            const index = this.menuPlaylist.indexOf(this.currentTrack) >= 0 ? this.menuPlaylist.indexOf(this.currentTrack) : 0;
            this.menuIndex = index;
            this.play(this.menuPlaylist[index]);
        }

        playWorldCup() {
            this.play('WORLD_CUP');
        }

        playBrasileirao() {
            this.play('BRASILEIRAO');
        }

        playMatch() {
            // A multidão procedural substitui o mp3 durante a partida para
            // poder reagir ao perigo, ao gol e aos pênaltis em tempo real.
            if (this.currentAudio && !this.currentAudio.paused) {
                this.currentAudio.pause();
                this.currentAudio.currentTime = 0;
            }
            this.currentTrack = 'MATCH';
            this.currentAudio = null;
            this.startCrowdAmbience();
        }

        stop() {
            this.stopCrowdAmbience();
            if (this.currentAudio) {
                this.currentAudio.pause();
                this.currentAudio.currentTime = 0;
            }
            this.currentTrack = null;
            this.currentAudio = null;
            this.menuIndex = 0;
            this.muted = false;
            this.volumeScale = 1;
            this.baseVolumes = {};
        }
    }

    window.AudioManager = AudioManager;
})();
