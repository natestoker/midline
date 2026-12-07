import type { Project } from '../schema/types';

// Rise 360 target. The package is a ZIP for Rise's Code Block upload, with
// the course as index.html at the root (Rise refuses a ZIP without one).
// This file writes the README and the older alternative: a snippet to paste
// into a Code Block that iframes a copy of the course hosted elsewhere and
// relays its 'completed' postMessage.

export function riseSnippet(project: Project): string {
  return `<!-- Midline in a Rise 360 Code Block: "${project.title.replace(/"/g, "'")}" -->
<!--
  SETUP
  1. Upload index.html (from this package) anywhere you can host a file,
     for example https://yourdomain.com/courses/${slugify(project.title)}.html
  2. Replace COURSE_URL below with that address.
  3. In Rise: add a Code Block (Blocks > Code) and paste this whole snippet.
  4. Optional: in the code block settings, enable completion tracking so
     the continue-button divider waits for the interaction.
-->
<div id="ef-wrap" style="position:relative;width:100%;aspect-ratio:16/9;background:#111412;border-radius:12px;overflow:hidden">
  <iframe
    id="ef-frame"
    src="COURSE_URL"
    style="position:absolute;inset:0;width:100%;height:100%;border:0"
    allow="autoplay"
    title="${project.title.replace(/"/g, "'")}">
  </iframe>
</div>
<script>
  // Bridge: the course posts { source: 'elearnforge', event: 'completed' }
  // when its completion rule is met. Rise code blocks complete via the
  // block-completion postMessage contract.
  (function () {
    if (window.__efRiseBound) return;
    window.__efRiseBound = true;
    window.addEventListener('message', function (msg) {
      var d = msg && msg.data;
      if (!d || d.source !== 'elearnforge') return;
      if (d.event === 'completed') {
        // Signal Rise that this code block is complete.
        window.parent.postMessage({ type: 'BLOCK_COMPLETED' }, '*');
      }
    });
  })();
</script>
`;
}

function slugify(s: string): string {
  const c = s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return c || 'course';
}

export function riseReadme(project: Project): string {
  return `Midline for Rise 360 - "${project.title}"
====================================================

CONTENTS
  index.html                           The complete course (self-contained).
  hosted-option/rise-code-block.html   Only for the hosted route below.

UPLOAD THE ZIP (the usual way)
  1. In Rise, add a Code block.
  2. Choose to upload a ZIP file and pick this ZIP as it is. Do not unzip
     it. Rise looks for index.html at the top of the ZIP.

HOSTED ROUTE (if you would rather host the course yourself)
  1. Unzip, and host index.html somewhere your learners can reach over
     https (your site, a CDN).
  2. Open hosted-option/rise-code-block.html in a text editor and replace
     COURSE_URL with the hosted address.
  3. In Rise, add a Code block and paste the whole snippet.

COMPLETION
  The course posts a message ({ source: 'elearnforge', event: 'completed' })
  to the page that embeds it when its completion rule is met. With the ZIP
  upload, set the block's completion in Rise's own block settings; Midline
  has not confirmed that Rise reads this message from an uploaded ZIP. With
  the hosted route, the snippet relays it; if your Rise version expects a
  different message, change the one window.parent.postMessage line at the
  bottom of the snippet.

NOTE
  The same index.html also works as a Storyline web object.
`;
}
