'use strict';

GAMES.push({
  id: 'railweaver',
  title: 'RAILWEAVER',
  description: 'Build a beautiful miniature railway empire. Connect towns and industries, transport passengers and cargo, manage railway traffic, and watch your settlements develop into thriving cities.',
  category: 'Games',
  featured: true,
  tags: ['Railway management', 'Simulation strategy', 'Keyboard + touch'],
  artId: 'railweaver',
  palette: ['#d6a455', '#8aa076', '#254939'],
  metadata: { category: 'Transportation / Management', orientation: 'any', supportsPause: true, supportsPersistentSave: true },
});

const railweaverArcadeCount = GAMES.filter(game => !game.hidden).length;
heroStatus.textContent = `${railweaverArcadeCount} playable experiments`;
footerCount.textContent = String(railweaverArcadeCount);
renderFeaturedCollection();
render('All');
