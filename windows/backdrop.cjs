function supportsAcrylic(platform, version) {
  if (platform !== 'win32') return false;
  const match = /^(\d+)\.\d+\.(\d+)(?:\.\d+)?$/.exec(version);
  return !!match && (Number(match[1]) > 10 || (Number(match[1]) === 10 && Number(match[2]) >= 22621));
}

function applyBackdrop(window, theme, supported, previous) {
  const opaque = theme.shouldUseDarkColors ? '#1c2330' : '#eef0f7';
  const acrylic = supported && typeof window.setBackgroundMaterial === 'function' &&
    theme.prefersReducedTransparency === false && !theme.shouldUseHighContrastColors &&
    !theme.inForcedColorsMode;

  if (acrylic && previous?.acrylic) return previous;
  if (!acrylic && previous?.acrylic === false && previous.color === opaque) return previous;

  try {
    if (acrylic) {
      window.setBackgroundMaterial('acrylic');
      window.setBackgroundColor('#00000000');
      return { acrylic: true, color: '#00000000' };
    }
  } catch {
    // Restore a solid content background even if the compositor rejects Acrylic.
  }

  window.setBackgroundColor(opaque);
  if (supported && typeof window.setBackgroundMaterial === 'function') {
    try { window.setBackgroundMaterial('none'); } catch {}
  }
  return { acrylic: false, color: opaque };
}

module.exports = { supportsAcrylic, applyBackdrop };
