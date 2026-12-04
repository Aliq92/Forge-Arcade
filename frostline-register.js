'use strict';

GAMES.push({
  id: 'frostline',
  title: 'FROSTLINE',
  description: 'Build a thriving settlement in a frozen wilderness. Manage resources, connect heating networks, rescue survivors, and protect your people through increasingly severe winters.',
  category: 'Games',
  featured: true,
  tags: ['Settlement strategy', 'Survival simulation', 'Keyboard + touch'],
  artId: 'frostline',
  palette: ['#a4c9d5', '#f5b572', '#1a3444'],
  metadata: { category: 'Strategy / Survival', orientation: 'any', supportsPause: true, supportsPersistentSave: true },
});

heroStatus.textContent = `${GAMES.filter(game => !game.hidden).length} playable experiments`;
footerCount.textContent = String(GAMES.filter(game => !game.hidden).length);
renderFeaturedCollection();
render('All');
