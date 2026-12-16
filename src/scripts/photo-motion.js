// Map one uncropped bitmap into a cover or contain aperture. Keep the clip
// in bitmap coordinates so both axes always share a single scale.
export function photoFrame(bitmap, box, fit, position = '50% 50%') {
  const scale = (fit === 'cover' ? Math.max : Math.min)(
    box.width / bitmap.width, box.height / bitmap.height
  );
  const [x, y] = position.split(' ').map(value => value.endsWith('%') ? parseFloat(value) / 100 : .5);
  const dx = (box.width - bitmap.width * scale) * x;
  const dy = (box.height - bitmap.height * scale) * (y ?? .5);
  const crop = [dy, box.width - bitmap.width * scale - dx, box.height - bitmap.height * scale - dy, dx]
    .map(distance => Math.max(0, -distance / scale) + 'px');
  return {
    transform: `translate(${box.left + dx}px, ${box.top + dy}px) scale(${scale})`,
    clipPath: `inset(${crop.join(' ')})`
  };
}

export function capturePhoto(image) {
  if (!image?.naturalWidth || !image.naturalHeight) return;
  const rect = image.getBoundingClientRect();
  if (!rect.width || !rect.height || rect.bottom <= 0 || rect.top >= innerHeight) return;
  const style = getComputedStyle(image);
  const bitmap = { width: image.naturalWidth, height: image.naturalHeight };
  return {
    ...bitmap, src: image.currentSrc || image.src, filter: style.filter,
    frame: photoFrame(bitmap, rect, style.objectFit, style.objectPosition)
  };
}

// A dialog is in the top layer, so its flight must also be a dialog child.
export function flyPhoto(host, source, target, duration, reverse = false) {
  const rect = target.getBoundingClientRect();
  if (!rect.width || !rect.height || rect.bottom <= 0 || rect.top >= innerHeight) return;
  const style = getComputedStyle(target);
  const end = photoFrame(source, rect, style.objectFit, style.objectPosition);
  const image = document.createElement('img');
  image.alt = '';
  image.src = source.src;
  image.className = 'photo-flight';
  Object.assign(image.style, {
    position: 'fixed', inset: '0 auto auto 0', margin: '0', maxWidth: 'none', maxHeight: 'none',
    width: source.width + 'px', height: source.height + 'px', transformOrigin: '0 0',
    pointerEvents: 'none', zIndex: '28', filter: source.filter
  });
  host.append(image);
  const animation = image.animate(reverse ? [end, source.frame] : [source.frame, end], {
    duration, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'both' // --ease-out
  });
  animation.finished.then(() => image.remove(), () => image.remove());
  return animation;
}
