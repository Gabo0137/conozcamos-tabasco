document.addEventListener('DOMContentLoaded', () => {
    const timing = { slow: 760, normal: 500, fast: 300, veryFast: 220 };
    const baseCard = document.querySelector('.zapateado-card');
    const demoContainer = baseCard?.parentElement;
    const valceoContainer = document.getElementById('valceoDemoContainer');
    let activeSimulator = null;
    let activeView = 'menu';
    const progressionKey = 'tambor_toque_progress_v1';
    let rhythmProgress = { zapateado: false, valceo: false };
    try {
        const saved = JSON.parse(localStorage.getItem(progressionKey));
        if (saved && typeof saved === 'object') {
            rhythmProgress = {
                zapateado: saved.zapateado === true,
                valceo: saved.valceo === true
            };
        }
    } catch { /* El recorrido sigue disponible aunque el almacenamiento no responda. */ }

    function persistRhythmProgress() {
        try { localStorage.setItem(progressionKey, JSON.stringify(rhythmProgress)); } catch { /* Opcional. */ }
    }

    const rhythmConfigs = {
        zapateado: {
            title: 'Zapateado',
            groups: [['D', 'I', 'I'], ['D', 'I', 'I'], ['D', 'I', 'D', 'I', 'D', 'I']],
            audio: {
                left: 'Valceo/I-1.mp3',
                right: 'Valceo/D-1.mp3'
            }
        },
        valceo: {
            title: 'Valceo',
            groups: [['D', 'I'], ['D', 'I'], ['D', 'I'], ['D', 'I'], ['D', 'I'], ['D', 'I']],
            audio: {
                specialRight: 'Valceo/D-1.mp3',
                specialRightIndex: 6,
                left: 'Valceo/I-1.mp3',
                right: 'Valceo/D-2.mp3'
            }
        }
    };

    function flattenGroups(groups) {
        return groups.flat();
    }

    function renderSequence(card, config) {
        const groupsContainer = card.querySelector('.sequence-groups');
        const sequence = flattenGroups(config.groups);
        groupsContainer.replaceChildren();
        config.groups.forEach((group, groupIndex) => {
            const groupElement = document.createElement('span');
            groupElement.className = 'sequence-group';
            group.forEach((hand, hitIndex) => {
                const index = config.groups.slice(0, groupIndex).flat().length + hitIndex;
                const hit = document.createElement('span');
                hit.className = 'sequence-hit';
                hit.dataset.hit = index;
                hit.setAttribute('aria-label', `Golpe ${index + 1}, mano ${hand === 'D' ? 'derecha' : 'izquierda'}`);
                hit.textContent = hand;
                groupElement.appendChild(hit);
                if (hitIndex < group.length - 1) {
                    const dash = document.createElement('span');
                    dash.className = 'sequence-dash';
                    dash.textContent = '-';
                    groupElement.appendChild(dash);
                }
            });
            groupsContainer.appendChild(groupElement);
            if (groupIndex < config.groups.length - 1) {
                const divider = document.createElement('span');
                divider.className = 'sequence-divider';
                divider.textContent = '|';
                groupsContainer.appendChild(divider);
            }
        });
        card.querySelector('.zapateado-sequence').setAttribute('aria-label', `Secuencia del ritmo ${config.title}`);
        return sequence;
    }

    function isolateSvgIds(card, prefix) {
        const svg = card.querySelector('.zapateado-drum');
        if (!svg) return;
        const replacements = new Map();
        svg.querySelectorAll('[id]').forEach(element => {
            const oldId = element.id;
            const newId = `${prefix}${oldId}`;
            replacements.set(oldId, newId);
            element.id = newId;
        });
        svg.querySelectorAll('*').forEach(element => {
            [...element.attributes].forEach(attribute => {
                let value = attribute.value;
                replacements.forEach((newId, oldId) => {
                    value = value.replaceAll(`#${oldId}`, `#${newId}`);
                });
                attribute.value = value;
            });
        });
    }

    function createSimulator(card, config, rhythmKey) {
        const sequence = renderSequence(card, config);
        const hits = [...card.querySelectorAll('.sequence-hit')];
        const rightStick = card.querySelector('.stick-right');
        const leftStick = card.querySelector('.stick-left');
        const ripple = card.querySelector('.hit-ripple');
        const playButton = card.querySelector('.demo-control.primary');
        const pauseButton = card.querySelectorAll('.demo-control')[1];
        const status = card.querySelector('.demo-status');
        const speedInputs = [...card.querySelectorAll('input[name="zapSpeed"], input[name="valceoSpeed"]')];
        let position = 0;
        let timer = null;
        let completionTimer = null;
        let isPlaying = false;
        let nextDue = 0;
        let currentSpeed = 'normal';
        const rhythmAudio = config.audio ? {
            specialRight: config.audio.specialRight ? new Audio(config.audio.specialRight) : null,
            left: new Audio(config.audio.left),
            right: new Audio(config.audio.right)
        } : null;
        let activeRhythmAudio = null;

        if (rhythmAudio) {
            Object.values(rhythmAudio).forEach(audio => {
                if (!audio) return;
                audio.preload = 'auto';
            });
        }

        function stopRhythmAudio() {
            const audio = activeRhythmAudio;
            activeRhythmAudio = null;
            if (!audio) return;

            audio.pause();
            audio.currentTime = 0;
        }

        function playHit(hand, index) {
            if (rhythmAudio) {
                const audio = hand === 'I'
                    ? rhythmAudio.left
                    : (rhythmAudio.specialRight && index === config.audio.specialRightIndex
                        ? rhythmAudio.specialRight
                        : rhythmAudio.right);
                stopRhythmAudio();
                audio.currentTime = 0;
                activeRhythmAudio = audio;
                audio.play().catch(() => {});
                return;
            }

        }

        function clearActive() {
            hits.forEach(hit => hit.classList.remove('is-active'));
            stopMotion();
        }

        function stopMotion() {
            [rightStick, leftStick, ripple].forEach(element => {
                element.getAnimations().forEach(animation => animation.cancel());
            });
            rightStick.classList.remove('is-hit');
            leftStick.classList.remove('is-hit');
            ripple.classList.remove('is-hit');
        }

        function animateStick(stick, hand, beatLength) {
            const resting = hand === 'D' ? 'rotate(27deg)' : 'rotate(-27deg)';
            const strike = hand === 'D' ? 'translateY(28px) rotate(4deg)' : 'translateY(18px) rotate(-8deg)';
            const duration = Math.min(230, Math.max(115, Math.round(beatLength * .72)));
            stick.getAnimations().forEach(animation => animation.cancel());
            const animation = stick.animate([
                { transform: resting, offset: 0 },
                { transform: strike, offset: .52 },
                { transform: resting, offset: 1 }
            ], { duration, easing: hand === 'D' ? 'cubic-bezier(.25,.8,.25,1)' : 'cubic-bezier(.32,.72,.34,1)', fill: 'none' });
            animation.finished.catch(() => {});
        }

        function animateRipple() {
            ripple.getAnimations().forEach(animation => animation.cancel());
            ripple.animate([
                { opacity: .9, transform: 'translate(-50%, -50%) scale(.5)' },
                { opacity: 0, transform: 'translate(-50%, -50%) scale(2.6)' }
            ], { duration: 230, easing: 'ease-out', fill: 'none' });
        }

        function renderHit(index) {
            clearActive();
            const hand = sequence[index];
            hits[index].classList.add('is-active');
            animateStick(hand === 'D' ? rightStick : leftStick, hand, timing[currentSpeed]);
            animateRipple();
            playHit(hand, index);
            status.textContent = `Golpe ${index + 1} de ${sequence.length}: mano ${hand === 'D' ? 'derecha' : 'izquierda'}.`;
        }

        function scheduleNext(delay = 0) {
            if (!isPlaying) return;
            timer = window.setTimeout(() => {
                if (!isPlaying) return;
                renderHit(position);
                position += 1;
                if (position >= sequence.length) {
                    isPlaying = false;
                    timer = null;
                    position = 0;
                    nextDue = 0;
                    rhythmProgress[rhythmKey] = true;
                    persistRhythmProgress();
                    updateTamborProgress();
                    playButton.classList.remove('is-selected');
                    pauseButton.classList.remove('is-selected');
                    completionTimer = window.setTimeout(() => {
                        clearActive();
                        status.textContent = '';
                    }, 260);
                    activeSimulator = null;
                    return;
                }
                nextDue = performance.now() + timing[currentSpeed];
                scheduleNext(timing[currentSpeed]);
            }, delay);
        }

        const api = {
            stopAndReset() {
                isPlaying = false;
                window.clearTimeout(timer);
                window.clearTimeout(completionTimer);
                timer = null;
                completionTimer = null;
                stopRhythmAudio();
                position = 0;
                nextDue = 0;
                clearActive();
                playButton.classList.remove('is-selected');
                pauseButton.classList.remove('is-selected');
                status.textContent = '';
            }
        };

        playButton.addEventListener('click', () => {
            if (isPlaying) return;
            if (activeSimulator && activeSimulator !== api) activeSimulator.stopAndReset();
            activeSimulator = api;
            isPlaying = true;
            playButton.classList.add('is-selected');
            pauseButton.classList.remove('is-selected');
            status.textContent = position ? 'Demostración reanudada.' : 'Reproduciendo…';
            scheduleNext(position ? Math.max(0, nextDue - performance.now()) : 0);
        });

        pauseButton.addEventListener('click', () => {
            if (!isPlaying) return;
            isPlaying = false;
            window.clearTimeout(timer);
            timer = null;
            playButton.classList.remove('is-selected');
            pauseButton.classList.add('is-selected');
            status.textContent = `Pausa en el golpe ${Math.max(1, Math.min(position, sequence.length))} de ${sequence.length}.`;
            stopRhythmAudio();
            stopMotion();
        });

        speedInputs.forEach(input => input.addEventListener('change', () => {
            currentSpeed = input.value;
            if (isPlaying) {
                window.clearTimeout(timer);
                nextDue = performance.now() + timing[currentSpeed];
                scheduleNext(timing[currentSpeed]);
            }
        }));

        return api;
    }

    if (!baseCard || !demoContainer || !valceoContainer) return;

    baseCard.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'));
    isolateSvgIds(baseCard, 'zapateado-');
    const valceoCard = baseCard.cloneNode(true);
    valceoCard.dataset.rhythm = 'valceo';
    valceoCard.querySelector('.rhythm-card-title').textContent = 'Valceo';
    valceoCard.querySelectorAll('input[name="zapSpeed"]').forEach(input => { input.name = 'valceoSpeed'; });
    valceoCard.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'));
    isolateSvgIds(valceoCard, 'valceo-');
    valceoContainer.appendChild(valceoCard);

    const zapateadoSimulator = createSimulator(baseCard, rhythmConfigs.zapateado, 'zapateado');
    const valceoSimulator = createSimulator(valceoCard, rhythmConfigs.valceo, 'valceo');

    // ===== Minijuego: desafíos individuales =====
    const gameChallengeName = document.getElementById('gameChallengeName');
    const gameCounter = document.getElementById('gameCounter');
    const gameReset = document.getElementById('gameReset');
    const gameResults = document.getElementById('gameResults');
    const expectedResult = document.getElementById('expectedResult');
    const playedResult = document.getElementById('playedResult');
    const gameModal = document.getElementById('gameModal');
    const gameModalTitle = document.getElementById('gameModalTitle');
    const gameModalAccept = document.getElementById('gameModalAccept');
    const gameHitButtons = [...document.querySelectorAll('[data-game-hand]')];
    function audioSequenceFor(rhythm) {
        return flatGroups(rhythmConfigs[rhythm].groups).map((hand, index) => ({ rhythm, index, hand }));
    }

    const gameChallenges = [
        {
            name: 'Zapateado',
            prompt: '¡Toca el ritmo Zapateado!',
            groups: rhythmConfigs.zapateado.groups,
            audioSequence: audioSequenceFor('zapateado')
        },
        {
            name: 'Valceo',
            prompt: '¡Toca el ritmo Valceo!',
            groups: rhythmConfigs.valceo.groups,
            audioSequence: audioSequenceFor('valceo')
        },
    ];
    let evaluationProgress = { zapateado: false, valceo: false };
    let currentChallenge;
    let gameExpected = [];
    let gamePlayed = [];
    let gameOutcome = 'error';

    function flatGroups(groups) { return groups.flat(); }

    function gameSound(hand, index) {
        const entry = currentChallenge.audioSequence[index];
        const config = rhythmConfigs[entry.rhythm].audio;
        const path = hand === 'I'
            ? config.left
            : (config.specialRight && entry.index === config.specialRightIndex
                ? config.specialRight
                : config.right);
        const audio = new Audio(path);
        audio.preload = 'auto';
        audio.play().catch(() => {});
    }

    function renderGameSequence(container, groups, played, showOutcome) {
        container.replaceChildren();
        let start = 0;
        groups.forEach((group, groupIndex) => {
            const available = played ? Math.max(0, Math.min(group.length, played.length - start)) : group.length;
            for (let offset = 0; offset < available; offset += 1) {
                const index = start + offset;
                const hand = group[offset];
                const hit = document.createElement('span');
                hit.className = 'game-result-hit';
                hit.textContent = (played ? played[index] : hand) || hand;
                if (showOutcome && played) {
                    hit.classList.add(index < gameExpected.length && played[index] === gameExpected[index] ? 'correct' : 'wrong');
                } else if (showOutcome && !played) {
                    hit.classList.add('correct');
                }
                container.appendChild(hit);
            }
            const hasMoreGroups = groupIndex < groups.length - 1;
            const hasMorePlayed = !played || played.length > start + group.length;
            if (hasMoreGroups && available > 0 && hasMorePlayed) {
                const divider = document.createElement('span');
                divider.className = 'game-result-separator';
                divider.textContent = '|';
                container.appendChild(divider);
            }
            start += group.length;
        });
    }

    function updateGameCounter() {
        gameCounter.textContent = `${gamePlayed.length} de ${gameExpected.length} golpes`;
    }

    function setGameButtonsDisabled(disabled) {
        gameHitButtons.forEach(button => { button.disabled = disabled; });
    }

    function showGameModal(message, outcome) {
        gameOutcome = outcome;
        gameModalTitle.textContent = message;
        gameModal.hidden = false;
        setGameButtonsDisabled(true);
        gameModalAccept.focus();
    }

    function chooseGameChallenge() {
        const nextChallenge = gameChallenges.find(challenge => !evaluationProgress[challenge.name.toLowerCase()]);
        currentChallenge = nextChallenge || gameChallenges[0];
        gameExpected = flatGroups(currentChallenge.groups);
        gamePlayed = [];
        gameChallengeName.textContent = currentChallenge.name;
        gameResults.hidden = true;
        gameModal.hidden = true;
        updateGameCounter();
        setGameButtonsDisabled(false);
    }

    function stopAllActivities() {
        zapateadoSimulator.stopAndReset();
        valceoSimulator.stopAndReset();
        activeSimulator = null;
        chooseGameChallenge();
    }

    function triggerGameHit(hand, button) {
        if (gameModal.hidden === false || gamePlayed.length >= gameExpected.length) return;
        button?.classList.add('is-playing');
        window.setTimeout(() => button?.classList.remove('is-playing'), 150);
        gameSound(hand, gamePlayed.length);
        gamePlayed.push(hand);
        updateGameCounter();
        const index = gamePlayed.length - 1;
        if (gamePlayed[index] !== gameExpected[index]) {
            showGameModal('¡Ups! Te equivocaste en la secuencia.', 'error');
        } else if (gamePlayed.length === gameExpected.length) {
            showGameModal('¡Excelente! Has tocado correctamente el ritmo solicitado.', 'success');
        }
    }

    gameHitButtons.forEach(button => {
        button.addEventListener('click', () => triggerGameHit(button.dataset.gameHand, button));
    });

    window.addEventListener('keydown', event => {
        if (event.repeat) return;
        const hand = event.key.toUpperCase();
        if (hand !== 'D' && hand !== 'I') return;
        if (activeView !== 'game') return;
        event.preventDefault();
        if (activeView === 'game') {
            const button = gameHitButtons.find(candidate => candidate.dataset.gameHand === hand);
            triggerGameHit(hand, button);
        }
    });

    gameModalAccept.addEventListener('click', () => {
        gameModal.hidden = true;
        if (gameOutcome === 'success') {
            evaluationProgress[currentChallenge.name.toLowerCase()] = true;
            const completedBoth = evaluationProgress.zapateado && evaluationProgress.valceo;
            updateTamborProgress();
            nextButton.disabled = !completedBoth;
            if (!completedBoth) {
                chooseGameChallenge();
                gameResults.hidden = true;
                return;
            }
        }
        gameResults.hidden = false;
        renderGameSequence(expectedResult, currentChallenge.groups, null, gameOutcome === 'success');
        renderGameSequence(playedResult, currentChallenge.groups, gamePlayed, true);
        gameReset.focus();
    });

    gameReset.addEventListener('click', () => {
        chooseGameChallenge();
        gameResults.hidden = false;
        expectedResult.replaceChildren();
        playedResult.replaceChildren();
    });
    chooseGameChallenge();

    const stages = [...document.querySelectorAll('[data-tambor-stage-view]')];
    const progress = document.getElementById('tamborProgress');
    const progressFill = document.getElementById('tamborProgressFill');
    const progressSteps = [...document.querySelectorAll('[data-tambor-stage]')];
    const backButton = document.getElementById('btnBack');
    const previousButton = document.getElementById('tamborPrevious');
    const nextButton = document.getElementById('tamborNext');
    let currentStage = 0;

    function updateTamborProgress() {
        const percentage = Math.round(currentStage * (100 / Math.max(1, progressSteps.length - 1)));
        if (progress) {
            progress.setAttribute('aria-valuenow', String(percentage));
            progressFill.style.width = `${percentage}%`;
        }
        progressSteps.forEach(step => {
            const stage = Number(step.dataset.tamborStage);
            step.classList.toggle('is-current', stage === currentStage);
            step.classList.toggle('is-complete', stage < currentStage);
        });
    }

    function showStage(index) {
        if (index === 6 && !(evaluationProgress.zapateado && evaluationProgress.valceo)) return;
        const nextStage = Math.max(0, Math.min(stages.length - 1, index));
        stopAllActivities();
        currentStage = nextStage;
        activeView = nextStage === 2 ? 'zapateado' : nextStage === 4 ? 'valceo' : nextStage === 5 ? 'game' : nextStage === 6 ? 'final' : 'info';
        stages.forEach((stage, stageIndex) => {
            const visible = stageIndex === currentStage;
            stage.hidden = !visible;
            stage.classList.toggle('is-visible', visible);
        });
        baseCard.hidden = currentStage !== 2;
        valceoCard.hidden = currentStage !== 4;
        previousButton.disabled = currentStage === 0;
        nextButton.disabled = currentStage === stages.length - 1 || (currentStage === 5 && !(evaluationProgress.zapateado && evaluationProgress.valceo));
        updateTamborProgress();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    previousButton?.addEventListener('click', () => showStage(currentStage - 1));
    nextButton?.addEventListener('click', () => showStage(currentStage + 1));
    progressSteps.forEach(step => step.addEventListener('click', () => showStage(Number(step.dataset.tamborStage))));

    backButton?.addEventListener('click', () => {
        stopAllActivities();
        window.location.href = 'sonidos.html?menu=1#sound-options';
    });

    document.getElementById('tamborViewContents')?.addEventListener('click', () => showStage(0));
    document.getElementById('tamborFinish')?.addEventListener('click', () => {
        window.location.href = 'sonidos.html?menu=1#sound-options';
    });

    // Cada entrada al módulo comienza en el primer contenido;
    // el progreso de las pruebas se conserva por separado.
    showStage(0);
});
