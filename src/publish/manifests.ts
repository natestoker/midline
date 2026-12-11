// Package descriptor templates. Kept minimal and standards-conformant:
// one organization, one SCO/activity, launch href index.html. This shape
// resolves correctly in SCORM Cloud and in item-identifierref -> resource
// href viewers (including natestoker.com/scorm-viewer.html).

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function slug(s: string): string {
  const cleaned = s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return cleaned || 'course';
}

export function scorm12Manifest(title: string, masteryScore?: number): string {
  const id = slug(title);
  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="${id}-manifest" version="1.2"
  xmlns="http://www.imsproject.org/xsd/imscp_rootv1p1p2"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://www.imsproject.org/xsd/imscp_rootv1p1p2 imscp_rootv1p1p2.xsd
                      http://www.imsglobal.org/xsd/imsmd_rootv1p2p1 imsmd_rootv1p2p1.xsd
                      http://www.adlnet.org/xsd/adlcp_rootv1p2 adlcp_rootv1p2.xsd">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>1.2</schemaversion>
  </metadata>
  <organizations default="${id}-org">
    <organization identifier="${id}-org">
      <title>${esc(title)}</title>
      <item identifier="${id}-item" identifierref="${id}-resource">
        <title>${esc(title)}</title>${masteryScore === undefined ? '' : `
        <adlcp:masteryscore>${Math.round(masteryScore)}</adlcp:masteryscore>`}
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="${id}-resource" type="webcontent" adlcp:scormtype="sco" href="index.html">
      <file href="index.html" />
    </resource>
  </resources>
</manifest>
`;
}

// What each SCORM 2004 edition calls itself in the manifest. 2nd edition
// was published as "CAM 1.3", before ADL started naming editions.
const SCHEMA_VERSION_2004: Record<2 | 3 | 4, string> = {
  2: 'CAM 1.3',
  3: '2004 3rd Edition',
  4: '2004 4th Edition'
};

export function scorm2004Manifest(title: string, passingScore?: number, edition: 2 | 3 | 4 = 4): string {
  const id = slug(title);
  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="${id}-manifest" version="1"
  xmlns="http://www.imsglobal.org/xsd/imscp_v1p1"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_v1p3"
  xmlns:adlseq="http://www.adlnet.org/xsd/adlseq_v1p3"
  xmlns:adlnav="http://www.adlnet.org/xsd/adlnav_v1p3"
  xmlns:imsss="http://www.imsglobal.org/xsd/imsss"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://www.imsglobal.org/xsd/imscp_v1p1 imscp_v1p1.xsd
                      http://www.adlnet.org/xsd/adlcp_v1p3 adlcp_v1p3.xsd
                      http://www.adlnet.org/xsd/adlseq_v1p3 adlseq_v1p3.xsd
                      http://www.adlnet.org/xsd/adlnav_v1p3 adlnav_v1p3.xsd
                      http://www.imsglobal.org/xsd/imsss imsss_v1p0.xsd">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>${SCHEMA_VERSION_2004[edition]}</schemaversion>
  </metadata>
  <organizations default="${id}-org">
    <organization identifier="${id}-org">
      <title>${esc(title)}</title>
      <item identifier="${id}-item" identifierref="${id}-resource">
        <title>${esc(title)}</title>${passingScore === undefined ? '' : `
        <imsss:sequencing>
          <imsss:objectives>
            <imsss:primaryObjective objectiveID="PRIMARYOBJ" satisfiedByMeasure="true">
              <imsss:minNormalizedMeasure>${(passingScore / 100).toFixed(2)}</imsss:minNormalizedMeasure>
            </imsss:primaryObjective>
          </imsss:objectives>
        </imsss:sequencing>`}
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="${id}-resource" type="webcontent" adlcp:scormType="sco" href="index.html">
      <file href="index.html" />
    </resource>
  </resources>
</manifest>
`;
}

export function tincanXml(title: string, activityId: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<tincan xmlns="http://projecttincan.com/tincan.xsd">
  <activities>
    <activity id="${esc(activityId)}" type="http://adlnet.gov/expapi/activities/course">
      <name>${esc(title)}</name>
      <description lang="en-US">${esc(title)} - published with Midline</description>
      <launch lang="en-US">index.html</launch>
    </activity>
  </activities>
</tincan>
`;
}

export function activityIdFor(title: string): string {
  return `https://elearnforge.local/course/${slug(title)}`;
}

// AICC course structure files (CMI001 v4): one course, one assignable unit
// that launches index.html over HACP. Comma-separated files quote every
// value; a quote inside a value is doubled.
export function aiccFiles(title: string, masteryScore?: number): Record<string, string> {
  const id = slug(title).slice(0, 40);
  const q = (s: string) => `"${s.replace(/"/g, '""').replace(/[\r\n]+/g, ' ')}"`;
  const row = (cells: string[]) => cells.map(q).join(',');
  const crlf = (lines: string[]) => lines.join('\r\n') + '\r\n';
  return {
    'course.crs': crlf([
      '[Course]',
      'Course_Creator=Midline',
      `Course_ID=${id}`,
      'Course_System=Midline',
      `Course_Title=${title.replace(/[\r\n]+/g, ' ')}`,
      'Level=1',
      'Max_Fields_CST=2',
      'Total_AUs=1',
      'Total_Blocks=0',
      'Version=4.0',
      '[Course_Behavior]',
      'Max_Normal=99',
      '[Course_Description]',
      title.replace(/[\r\n]+/g, ' ')
    ]),
    'course.au': crlf([
      row(['System_ID', 'Type', 'Command_Line', 'File_Name', 'Max_Score', 'Mastery_Score', 'Max_Time_Allowed', 'Time_Limit_Action', 'System_Vendor', 'Core_Vendor', 'Web_Launch', 'AU_Password']),
      row(['A1', '', '', 'index.html', '100', masteryScore === undefined ? '' : String(masteryScore), '', '', 'Midline', '', '', ''])
    ]),
    'course.des': crlf([
      row(['System_ID', 'Developer_ID', 'Title', 'Description']),
      row(['A1', id, title, title])
    ]),
    'course.cst': crlf([
      row(['Block', 'Member']),
      row(['root', 'A1'])
    ])
  };
}

// cmi5 course structure: one course with one AU that launches index.html.
// moveOn tells the LMS what satisfies the AU; masteryScore (0..1) is the
// pass mark the LMS hands back at launch.
export function cmi5Xml(title: string, courseId: string, opts: { needsPass: boolean; masteryScore?: number }): string {
  const mastery = opts.masteryScore === undefined ? '' : ` masteryScore="${(opts.masteryScore / 100).toFixed(2)}"`;
  const moveOn = opts.needsPass ? 'CompletedAndPassed' : 'Completed';
  return `<?xml version="1.0" encoding="UTF-8"?>
<courseStructure xmlns="https://w3id.org/xapi/profiles/cmi5/v1/CourseStructure.xsd">
  <course id="${esc(courseId)}">
    <title><langstring lang="en-US">${esc(title)}</langstring></title>
    <description><langstring lang="en-US">${esc(title)} - published with Midline</langstring></description>
  </course>
  <au id="${esc(courseId)}/au" moveOn="${moveOn}"${mastery} launchMethod="AnyWindow">
    <title><langstring lang="en-US">${esc(title)}</langstring></title>
    <description><langstring lang="en-US">${esc(title)}</langstring></description>
    <url>index.html</url>
  </au>
</courseStructure>
`;
}
