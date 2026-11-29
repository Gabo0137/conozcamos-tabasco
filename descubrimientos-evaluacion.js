document.addEventListener('DOMContentLoaded', () => {
    const evaluation = document.getElementById('discoveryEvaluation');
    if (!evaluation) return;

    const welcomeStart = document.getElementById('finalWelcomeStart');
    const stages = [...document.querySelectorAll('[data-eval-stage]')];
    const progressSteps = [...document.querySelectorAll('[data-eval-step]')];
    const progress = document.getElementById('discoveryProgress');
    const progressFill = document.getElementById('discoveryProgressFill');
    const previous = document.getElementById('discoveryPrev');
    const next = document.getElementById('discoveryNext');
    const check = document.getElementById('discoveryCheck');
    const controls = document.getElementById('discoveryControls');
    const status = document.getElementById('discoveryAttemptStatus');
    const result = document.getElementById('discoveryResult');
    const final = document.getElementById('discoveryFinal');
    const retry = document.getElementById('discoveryRetry');
    const rhythmRetry = document.getElementById('rhythmRetry');
    const rhythmCounter = document.getElementById('evalRhythmCounter');
    const rhythmImage = document.querySelector('.rhythm-evaluation img');
    const expectedValceo = Array(6).fill(['D', 'I']).flat();
    const targetLA = { thumb: 'covered', front: Array(6).fill('covered') };
    const answers = Array(7).fill(false);
    const records = Array.from({ length: 7 }, () => ({ attempts: 0, errors: 0, correct: false, startedAt: Date.now(), elapsed: 0 }));
    let current = 0;
    let selectedValue = null;
    let selectedMaterial = null;
    let materialPlacements = { flauta: [], tambor: [] };
    let fluteState = { thumb: 'open', front: Array(6).fill('open') };
    let rhythmPlayed = [];
    let rhythmAttemptOpen = false;
    let rhythmAudio = null;
    let finished = false;

    function updateProgress() {
        const percentage = Math.round((current / Math.max(1, stages.length - 1)) * 100);
        progress.setAttribute('aria-valuenow', String(percentage));
        progressFill.style.width = `${percentage}%`;
        progressSteps.forEach((step, index) => {
            step.classList.toggle('is-current', index === current);
            step.classList.toggle('is-complete', index < current);
        });
    }

    function resetCurrentActivity() {
        selectedValue = null;
        selectedMaterial = null;
        materialPlacements = { flauta: [], tambor: [] };
        document.querySelectorAll('.discovery-stage button').forEach(button => button.classList.remove('is-selected'));
        document.querySelectorAll('.material-target').forEach(target => {
            target.classList.remove('is-filled','is-correct','is-incorrect');
            target.querySelectorAll('.placed-material').forEach(item => item.remove());
        });
        document.querySelectorAll('.material-chip').forEach(chip => { chip.hidden = false; chip.classList.remove('is-selected'); });
        fluteState = { thumb: 'open', front: Array(6).fill('open') };
        document.querySelectorAll('.eval-tube button').forEach(button => button.classList.remove('is-covered'));
        document.querySelector('.eval-flute')?.classList.remove('is-correct','is-incorrect');
        document.querySelector('.rhythm-evaluation')?.classList.remove('is-correct','is-incorrect');
        rhythmPlayed = [];
        rhythmAttemptOpen = false;
        rhythmAudio?.pause();
        if (rhythmAudio) rhythmAudio.currentTime = 0;
        rhythmAudio = null;
        rhythmImage?.classList.remove('is-hit');
        if (rhythmCounter) rhythmCounter.textContent = '0 de 12 golpes';
        check.disabled = current === 5;
        check.dataset.advance = 'false';
        check.textContent = 'Comprobar';
    }

    function showStage(index) {
        if (finished || index < 0 || index >= stages.length) return;
        current = index;
        stages.forEach((stage, stageIndex) => {
            stage.hidden = stageIndex !== current;
            stage.classList.toggle('is-active', stageIndex === current);
        });
        stages[current].append(controls);
        resetCurrentActivity();
        previous.disabled = current === 0;
        next.disabled = true;
        check.hidden = false;
        status.textContent = '';
        updateProgress();
        window.scrollTo(0, 0);
    }

    function advanceStage() {
        if (!answers[current]) return;
        if (current === stages.length - 1) {
            const score = answers.filter(Boolean).length;
            if (score === stages.length) showFinal(score); else showResult(score);
            return;
        }
        showStage(current + 1);
    }

    function markChecked(correct) {
        const record = records[current];
        record.correct = correct;
        record.elapsed = Date.now() - record.startedAt;
        answers[current] = correct;
        if (correct) {
            check.dataset.advance = 'true';
            check.textContent = current === stages.length - 1 ? 'Finalizar evaluación' : 'Siguiente actividad';
            check.disabled = false;
            next.disabled = false;
            status.textContent = 'Respuesta correcta. Continúa con la siguiente actividad.';
        } else {
            record.errors += 1;
            check.dataset.advance = 'false';
            check.textContent = 'Comprobar';
            check.disabled = false;
            next.disabled = true;
            status.textContent = 'Respuesta incorrecta. Puedes reintentar.';
        }
    }

    function checkStandardActivity() {
        const group = stages[current].querySelector('[data-answer-group]');
        if (!group || selectedValue === null) return;
        records[current].attempts += 1;
        const correct = selectedValue === 'correct';
        const selected = group.querySelector('.is-selected');
        selected?.classList.add(correct ? 'is-correct' : 'is-incorrect');
        group.querySelectorAll('button').forEach(button => { button.disabled = correct; });
        markChecked(correct);
    }

    function checkMaterials() {
        if (materialPlacements.flauta.length + materialPlacements.tambor.length < 4) return;
        records[current].attempts += 1;
        const correct = materialPlacements.flauta.includes('carrizo') && materialPlacements.flauta.includes('cera') && materialPlacements.tambor.includes('cedro') && materialPlacements.tambor.includes('piel');
        document.querySelectorAll('.material-target').forEach(target => target.classList.toggle('is-correct', correct));
        document.querySelectorAll('.material-target').forEach(target => target.classList.toggle('is-incorrect', !correct));
        markChecked(correct);
    }

    function checkFlute() {
        records[current].attempts += 1;
        const thumbCovered = document.querySelector('.eval-tube button[data-hole="thumb"]')?.classList.contains('is-covered');
        const frontCovered = [...document.querySelectorAll('.eval-tube button[data-hole]:not([data-hole="thumb"])')].map(button => button.classList.contains('is-covered'));
        const correct = thumbCovered === (targetLA.thumb === 'covered') && frontCovered.length === targetLA.front.length && frontCovered.every(Boolean);
        document.querySelector('.eval-flute')?.classList.toggle('is-correct', correct);
        document.querySelector('.eval-flute')?.classList.toggle('is-incorrect', !correct);
        markChecked(correct);
    }

    function checkRhythm() {
        if (rhythmPlayed.length !== expectedValceo.length) return;
        records[current].attempts += 1;
        const correct = rhythmPlayed.every((hand, index) => hand === expectedValceo[index]);
        document.querySelector('.rhythm-evaluation')?.classList.toggle('is-correct', correct);
        document.querySelector('.rhythm-evaluation')?.classList.toggle('is-incorrect', !correct);
        markChecked(correct);
    }

    function selectButton(button) {
        const group = button.closest('[data-answer-group]');
        group?.querySelectorAll('button').forEach(item => item.classList.remove('is-selected','is-correct','is-incorrect'));
        group?.querySelectorAll('button').forEach(item => { item.disabled = false; });
        button.classList.add('is-selected');
        selectedValue = button.dataset.value;
        check.disabled = false;
        next.disabled = false;
    }

    document.querySelectorAll('[data-answer-group] button').forEach(button => button.addEventListener('click', () => selectButton(button)));

    function placeMaterial(material, target) {
        if (!material || !target) return;
        Object.values(materialPlacements).forEach(list => { const index = list.indexOf(material); if (index >= 0) list.splice(index, 1); });
        const list = materialPlacements[target.dataset.instrument];
        if (!list.includes(material)) list.push(material);
        document.querySelectorAll('.material-target').forEach(item => {
            item.classList.toggle('is-filled', materialPlacements[item.dataset.instrument].length > 0);
            item.classList.remove('is-correct', 'is-incorrect');
        });
        target.classList.add('is-filled');
        let placed = target.querySelector(`[data-placed-material="${material}"]`);
        if (!placed) {
            placed = document.createElement('button');
            placed.type = 'button';
            placed.className = 'placed-material';
            placed.dataset.placedMaterial = material;
            placed.textContent = material === 'carrizo' ? 'Carrizo' : material === 'cera' ? 'Cera de abeja' : material === 'cedro' ? 'Madera de cedro' : 'Piel de venado';
            placed.addEventListener('click', event => {
                event.stopPropagation();
                selectedMaterial = material;
                Object.values(materialPlacements).forEach(items => { const index = items.indexOf(material); if (index >= 0) items.splice(index, 1); });
                placed.remove();
                target.classList.toggle('is-filled', target.querySelectorAll('.placed-material').length > 0);
                const sourceChip = document.querySelector(`.material-chip[data-material="${material}"]`);
                if (sourceChip) { sourceChip.hidden = false; sourceChip.classList.add('is-selected'); }
                check.disabled = true;
                next.disabled = true;
            });
            target.querySelector('.material-placements')?.append(placed);
        }
        const sourceChip = document.querySelector(`.material-chip[data-material="${material}"]`);
        if (sourceChip) { sourceChip.hidden = true; sourceChip.classList.remove('is-selected'); }
        selectedMaterial = null;
        check.disabled = materialPlacements.flauta.length + materialPlacements.tambor.length < 4;
        next.disabled = check.disabled;
    }

    document.querySelectorAll('.material-chip').forEach(chip => {
        chip.addEventListener('click', () => { selectedMaterial = chip.dataset.material; document.querySelectorAll('.material-chip').forEach(item => item.classList.remove('is-selected')); chip.classList.add('is-selected'); });
        chip.addEventListener('dragstart', event => event.dataTransfer.setData('text/plain', chip.dataset.material));
    });
    document.querySelectorAll('.material-target').forEach(target => {
        target.addEventListener('click', () => placeMaterial(selectedMaterial, target));
        target.addEventListener('dragover', event => event.preventDefault());
        target.addEventListener('drop', event => { event.preventDefault(); placeMaterial(event.dataTransfer.getData('text/plain'), target); });
    });

    document.querySelectorAll('.eval-tube button').forEach(hole => hole.addEventListener('click', () => {
        const key = hole.dataset.hole;
        if (key === 'thumb') fluteState.thumb = fluteState.thumb === 'open' ? 'covered' : 'open';
        else { const index = Number(key); fluteState.front[index] = fluteState.front[index] === 'open' ? 'covered' : 'open'; }
        hole.classList.toggle('is-covered');
        check.disabled = false;
        next.disabled = false;
    }));

    document.querySelectorAll('.eval-hole-label').forEach(label => {
        const toggleHole = () => document.querySelector(`.eval-tube button[data-hole="${label.dataset.hole}"]`)?.click();
        label.addEventListener('click', toggleHole);
        label.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleHole(); } });
    });

    document.querySelectorAll('[data-rhythm-hand]').forEach(button => button.addEventListener('click', () => {
        if (!rhythmAttemptOpen) { records[current].attempts += 1; rhythmAttemptOpen = true; }
        const hand = button.dataset.rhythmHand;
        rhythmPlayed.push(hand);
        rhythmAudio?.pause();
        rhythmAudio = new Audio(hand === 'D' ? 'Valceo/D-2.mp3' : 'Valceo/I-1.mp3');
        rhythmAudio.currentTime = 0;
        rhythmAudio.play().catch(() => {});
        rhythmImage?.classList.remove('is-hit');
        rhythmImage?.classList.add('is-hit');
        window.setTimeout(() => rhythmImage?.classList.remove('is-hit'), 180);
        button.classList.add('is-hit');
        window.setTimeout(() => button.classList.remove('is-hit'), 130);
        const correctSoFar = rhythmPlayed.every((value, index) => value === expectedValceo[index]);
        if (!correctSoFar) { records[current].errors += 1; rhythmPlayed = []; rhythmAttemptOpen = false; }
        if (rhythmCounter) rhythmCounter.textContent = `${rhythmPlayed.length} de 12 golpes`;
        check.disabled = rhythmPlayed.length !== expectedValceo.length;
        next.disabled = check.disabled;
    }));

    rhythmRetry?.addEventListener('click', () => {
        rhythmPlayed = [];
        rhythmAttemptOpen = false;
        rhythmCounter.textContent = '0 de 12 golpes';
        check.disabled = true;
        next.disabled = true;
        document.querySelector('.rhythm-evaluation')?.classList.remove('is-correct','is-incorrect');
        status.textContent = 'Secuencia reiniciada. Ejecuta los 12 golpes.';
    });

    function showResult(score) {
        evaluation.hidden = true;
        result.hidden = false;
        document.getElementById('discoveryResultTitle').textContent = 'Evaluación no aprobada';
        document.getElementById('discoveryResultText').textContent = `Obtuviste ${score} de 7 respuestas correctas. Debes completar correctamente todas las actividades para aprobar.`;
    }

    function showFinal(score) {
        finished = true;
        evaluation.hidden = true;
        final.hidden = false;
        final.dataset.score = String(score);
        window.scrollTo(0, 0);
    }

    function resetEvaluation() {
        answers.fill(false); records.forEach(record => { record.attempts = 0; record.errors = 0; record.correct = false; record.startedAt = Date.now(); record.elapsed = 0; });
        finished = false; result.hidden = true; final.hidden = true; evaluation.hidden = false; showStage(0);
    }

    check.addEventListener('click', () => {
        const activeIndex = stages.findIndex(stage => !stage.hidden);
        if (activeIndex >= 0) current = activeIndex;
        if (check.dataset.advance === 'true') { advanceStage(); return; }
        if (current === 2) checkMaterials();
        else if (current === 3) {
            const holes = [...document.querySelectorAll('.eval-tube button')];
            const correct = holes.length === 7 && holes.every(hole => hole.classList.contains('is-covered'));
            document.querySelector('.eval-flute')?.classList.toggle('is-correct', correct);
            document.querySelector('.eval-flute')?.classList.toggle('is-incorrect', !correct);
            markChecked(correct);
        }
        else if (current === 5) checkRhythm();
        else checkStandardActivity();
    });
    previous.addEventListener('click', () => showStage(current - 1));
    next.addEventListener('click', () => check.click());
    retry.addEventListener('click', resetEvaluation);
    document.getElementById('finishDiscovery').addEventListener('click', () => { window.location.href = 'course.html#mapa'; });
    document.getElementById('getCertificate').addEventListener('click', () => {
        const name = window.prompt('Escribe tu nombre completo para el certificado:');
        if (!name?.trim()) return;
        const date = new Intl.DateTimeFormat('es-MX', { dateStyle: 'long' }).format(new Date());
        const clean = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7E]/g, '');
        const lines = ['CERTIFICADO DE FINALIZACION', 'Cultura Musical Tabasqueña', `Se reconoce a: ${clean(name.trim())}`, 'Por culminar el recorrido por la tradicion musical', 'de los tamborileros de Tabasco.', `Fecha de finalizacion: ${clean(date)}`];
        const objects = ['1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj', '2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj', '3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources<< /Font<< /F1 4 0 R >> >> /Contents 5 0 R >>endobj', '4 0 obj<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>endobj'];
        const content = ['BT', '/F1 24 Tf', '72 680 Td', `(${clean(lines[0])}) Tj`, '0 -42 Td', '/F1 16 Tf', `(${clean(lines[1])}) Tj`, '0 -70 Td', '/F1 18 Tf', `(${clean(lines[2])}) Tj`, '0 -42 Td', '/F1 14 Tf', `(${clean(lines[3])}) Tj`, '0 -24 Td', `(${clean(lines[4])}) Tj`, '0 -54 Td', `(${clean(lines[5])}) Tj`, 'ET'].join('\n');
        objects.push(`5 0 obj<< /Length ${content.length} >>stream\n${content}\nendstream\nendobj`);
        let pdf = '%PDF-1.4\n'; const offsets = [0]; objects.forEach(object => { offsets.push(pdf.length); pdf += object + '\n'; }); const start = pdf.length; pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`; offsets.slice(1).forEach(offset => { pdf += `${String(offset).padStart(10, '0')} 00000 n \n`; }); pdf += `trailer<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
        const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' })); link.download = `certificado-${clean(name.trim()).replace(/\s+/g, '-').toLowerCase()}.pdf`; link.click(); window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    });

    if (welcomeStart) welcomeStart.addEventListener('click', () => window.setTimeout(() => { evaluation.hidden = false; showStage(0); }, 500));
    else { evaluation.hidden = false; showStage(0); }
});
