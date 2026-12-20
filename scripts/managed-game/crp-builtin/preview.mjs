export function displaySample(frame, step, observation, canvas) {
    if (step.clearOnly) {
        const chip = document.createElement('span');
        chip.style.setProperty('--color', 'rgb(' + observation.background.slice(0, 3).join(',') + ')');
        chip.textContent = observation.background.join(', ');
        document.getElementById('clears').append(chip);
        return;
    }
    const sample = document.getElementById('sample').content.cloneNode(true);
    const preview = sample.querySelector('canvas');
    const w = Math.min(canvas.width, canvas.height * 4 / 3);
    const h = w * 3 / 4;
    preview.getContext('2d').drawImage(canvas, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h,
        0, 0, preview.width, preview.height);
    sample.querySelector('b').textContent = step.label;
    sample.querySelector('small').textContent = 'Frame ' + frame;
    sample.querySelector('span').textContent = observation.draws + ' draw call · ' + observation.triangles + ' tam giác';
    const detail = sample.querySelector('code');
    if (step.order) {
        detail.textContent = step.order === 'normal' ? 'Tím phủ lên tinh thể'
            : step.order === 'reversed' ? 'Vàng phủ lên tinh thể' : 'Chỉ còn tinh thể';
    } else {
        detail.textContent = 'RGBA  ' + observation[step.side ?? 'background'].join(', ');
    }
    document.getElementById(step.order ? 'frames' : 'baseline').append(sample);
}
