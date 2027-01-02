'use strict';

const { config } = require('../config/env');
const { escapeHtml } = require('./emailService');

// Wording and layout of the four Study Planner emails. Each builder returns { subject, text, html }.

const plannerUrl = () => {
  const base = config.share.publicBaseUrl || (config.corsOrigins[0] || '').replace(/\/+$/, '');
  return base ? `${base}/study-planner` : '';
};

const niceDate = (value) =>
  new Date(value).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

const duration = (minutes) => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
};

/** items: { subject, sessionType, date, startTime, endTime } */
const describe = (s) => `${s.subject} (${s.sessionType}), ${niceDate(s.date)}, ${s.startTime} to ${s.endTime}`;

const layout = ({ subject, name, intro, sections = [], closing }) => {
  const url = plannerUrl();
  const greeting = `Hi ${String(name || '').trim() || 'there'},`;
  const text = [
    greeting,
    '',
    intro,
    ...sections.flatMap(({ heading, lines }) => ['', heading, ...lines.map((line) => `- ${line}`)]),
    '',
    closing,
    ...(url ? ['', `Open your study planner: ${url}`] : []),
    '',
    'You receive this because you have a study plan on NO_ARREAR.',
  ].join('\n');

  const html = [
    '<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;color:#1f1416">',
    '<div style="background:#140304;color:#ffef9f;padding:16px 24px;font-size:18px;font-weight:bold;border-bottom:4px solid #dc0000">NO_ARREAR</div>',
    '<div style="padding:20px 24px">',
    `<p>${escapeHtml(greeting)}</p>`,
    `<p>${escapeHtml(intro)}</p>`,
    ...sections.map(({ heading, lines }) =>
      `<h3 style="font-size:15px;margin:20px 0 8px">${escapeHtml(heading)}</h3><ul style="padding-left:18px;margin:0">${
        lines.map((line) => `<li style="margin-bottom:6px">${escapeHtml(line)}</li>`).join('')}</ul>`),
    `<p style="margin-top:20px">${escapeHtml(closing)}</p>`,
    url ? `<p><a href="${escapeHtml(url)}" style="display:inline-block;background:#dc0000;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold">Open study planner</a></p>` : '',
    '<p style="color:#6b7280;font-size:12px">You receive this because you have a study plan on NO_ARREAR.</p>',
    '</div></div>',
  ].join('');

  return { subject, text, html };
};

const upcomingEmail = (name, s) => layout({
  subject: `Study session at ${s.startTime}: ${s.subject}`,
  name,
  intro: 'Your study session starts soon.',
  sections: [{ heading: 'Session', lines: [describe(s)] }],
  closing: 'Get your notes ready and settle in.',
});

const missedEmail = (name, s) => layout({
  subject: `Missed study session: ${s.subject}`,
  name,
  intro: 'This session has ended and is not marked completed.',
  sections: [{ heading: 'Session', lines: [describe(s)] }],
  closing: 'If you did the work, mark it completed. If not, reschedule it so that it does not slip.',
});

const MAX_LISTED = 15;
const listed = (sessions) => [
  ...sessions.slice(0, MAX_LISTED).map(describe),
  ...(sessions.length > MAX_LISTED ? [`and ${sessions.length - MAX_LISTED} more`] : []),
];

const pendingEmail = (name, sessions) => layout({
  subject: `${sessions.length} study ${sessions.length === 1 ? 'session is' : 'sessions are'} pending`,
  name,
  intro: 'Here is the study work that is still waiting for you.',
  sections: [{ heading: 'Pending sessions', lines: listed(sessions) }],
  closing: 'Pick one and start. Mark each session completed as you finish it.',
});

const summaryEmail = (name, { day, completed, pending, minutes }) => {
  let closing = 'Tomorrow is a fresh start. One session is enough to get moving again.';
  if (completed.length && !pending.length) closing = 'Excellent work: everything on your list is done. Enjoy your rest.';
  else if (completed.length) closing = 'Good progress. Every finished session takes you closer to no arrears.';

  return layout({
    subject: `Your study summary for ${niceDate(day)}`,
    name,
    intro: `Completed: ${completed.length}. Pending: ${pending.length}. Total study time: ${duration(minutes)}.`,
    sections: [
      ...(completed.length ? [{ heading: 'Completed', lines: listed(completed) }] : []),
      ...(pending.length ? [{ heading: 'Still pending', lines: listed(pending) }] : []),
    ],
    closing,
  });
};

module.exports = { upcomingEmail, missedEmail, pendingEmail, summaryEmail };
