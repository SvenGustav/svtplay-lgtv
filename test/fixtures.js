'use strict';
/* Made-up answers in the shapes that app.js reads. No real programme, id or address is used. */

/* One episode as a teaser. over adds or replaces fields on the episode itself. */
const ep = (id, over) => {
  const item = Object.assign({ __typename: 'Episode', videoSvtId: id, name: id, urls: { svtplay: '/video/' + id + '/serien/' + id } }, over);
  return { heading: item.name, item };
};
const numbered = (id, n) => ep(id, { name: 'Avsnitt ' + n });
const show = (name, path) => ({ __typename: 'TvShow', name, urls: { svtplay: path } });
const season = (n, items) => ({ id: 'season-' + n, selectionType: 'season', name: 'Säsong ' + n, items });
const page = (name, ...sections) => ({ name, associatedContent: sections });
const details = (pg) => ({ data: { detailsPageByPath: pg } });
const list = (...items) => ({ data: { selectionById: { items } } });
const hits = (...items) => ({ data: { searchPage: { flat: { hits: items.map((i) => ({ teaser: i.item ? i : { heading: i.name, item: i } })) } } } });
const video = (id, over) => Object.assign({ svtId: id, rights: { drmCopyProtection: false }, videoReferences: [{ format: 'hls', url: 'https://video.test/' + id + '.m3u8' }] }, over);

/* A small SVT: a series with two seasons at /serien, plus lists, search and the video API. */
const twoSeasons = () => page('Serien', season(2, [numbered('b1', 1), numbered('b2', 2)]), season(1, [numbered('a1', 1), numbered('a2', 2), numbered('a3', 3)]));
function svt(url) {
  const m = /api\.svt\.se\/video\/([^/?]+)$/.exec(url);
  if (m) { return video(m[1]); }
  if (/DetailsPageQuery/.test(url)) {
    const at = JSON.parse(new URL(url).searchParams.get('variables')).path.split('/');
    return details(at[1] === 'video' ? { name: 'Ett avsnitt', video: { svtId: at[2] } } : twoSeasons());
  }
  if (/contento-search/.test(url)) { return hits(show('Serien', '/serien')); }
  if (/GridPage|CategoryPageQuery|ProgramsListing/.test(url)) { return list(show('Serien', '/serien'), show('Annat program', '/annat')); }
  return undefined;
}

module.exports = { ep, numbered, show, season, page, details, list, hits, video, twoSeasons, svt };
