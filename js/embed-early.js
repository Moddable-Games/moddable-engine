// Runs in the play page's <head>, before anything paints. The embed class
// used to arrive with the play module, which loads after first paint, so an
// embedded board showed the dark engine site for a moment first. Marking the
// root element here lets the stylesheet hide the site chrome from the start.
(function () {
  var params = new URLSearchParams(location.search)
  if (!params.has('embed')) return
  document.documentElement.classList.add('embed-mode')
  var bg = params.get('bg')
  if (bg) document.documentElement.style.background = bg.charAt(0) === '#' ? bg : '#' + bg
})()
