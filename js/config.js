'use strict';
window.APP_CONTACT_URL = 'https://tellmeanything.link/u/joebinden';
window.FACTORY_CONFIG = {
  appearance: { theme: "system", language: "system" },
  shortcuts: { settingsKey: "S" },
  media: {
    maxBoxes: 10,
    imageExtensions: ['jpg','jpeg','png','webp','gif','bmp','avif'],
    videoExtensions: ['mp4','webm','ogv','mov','m4v'],
    videoDefaults: { autoplay: true, muted: true, loop: true, volume: 0.2 },
    loopMinSeconds: 1,
    defaultFit: 'cover',
    zoom: { initial: 1, min: 0.6, max: 5, step: 0.1 }
  },
  layout: { gap: 4, initialWeight: 1, minWeight: 0.1, weightStep: 0.1, groupingEnabled: true, groupingDelaySeconds: 1 },
  drawing: {
    initialTool: 'line',
    initialColor: '#ff4444',
    colors: ['#ff4444','#ffdb40','#40db70','#409cff','#ffffff','#000000'],
    thickness: { initial: 3, min: 1, max: 20, step: 1 }
  }
};

window.APP_CONFIG = JSON.parse(JSON.stringify(window.FACTORY_CONFIG));
