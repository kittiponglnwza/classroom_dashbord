import { cleanText, sanitizeAttachmentList } from './attachments.js';

export const sanitizeWorkspaceContext = (rawContext) => {
  if (!rawContext || typeof rawContext !== 'object') {
    return {
      lang: 'th',
      studentName: '',
      currentLocalTime: '',
      assignments: [],
      resources: [],
      schedule: [],
      exams: [],
      courses: [],
    };
  }

  const lang = rawContext.lang === 'en' ? 'en' : 'th';
  const studentName = cleanText(rawContext.studentName, 80);
  const currentLocalTime = cleanText(rawContext.currentLocalTime, 64);

  const assignments = Array.isArray(rawContext.assignments)
    ? rawContext.assignments.slice(0, 35).map((item) => ({
        title: cleanText(item?.title, 140),
        course: cleanText(item?.course, 100),
        courseCode: cleanText(item?.courseCode, 30),
        dueDate: cleanText(item?.dueDate, 40),
        status: cleanText(item?.status, 20),
        points: Number.isFinite(Number(item?.points)) ? Number(item.points) : null,
        description: cleanText(item?.description, 180),
        attachments: sanitizeAttachmentList(item?.attachments, 6),
      })).filter((a) => a.title)
    : [];

  const resources = Array.isArray(rawContext.resources)
    ? rawContext.resources.slice(0, 12).map((resItem) => ({
        title: cleanText(resItem?.title, 140),
        course: cleanText(resItem?.course, 100),
        courseCode: cleanText(resItem?.courseCode, 30),
        type: cleanText(resItem?.type, 24),
        description: cleanText(resItem?.description, 140),
        attachments: sanitizeAttachmentList(resItem?.attachments, 4),
      })).filter((r) => r.title || r.description || r.attachments.length > 0)
    : [];

  const schedule = Array.isArray(rawContext.schedule)
    ? rawContext.schedule.slice(0, 30).map((slot) => ({
        title: cleanText(slot?.title, 120),
        courseCode: cleanText(slot?.courseCode, 30),
        day: cleanText(slot?.day, 20),
        startTime: cleanText(slot?.startTime, 16),
        endTime: cleanText(slot?.endTime, 16),
        room: cleanText(slot?.room, 40),
      })).filter((s) => s.title)
    : [];

  const exams = Array.isArray(rawContext.exams)
    ? rawContext.exams.slice(0, 20).map((exam) => ({
        courseCode: cleanText(exam?.courseCode || exam?.subjectCode, 30),
        subjectName: cleanText(exam?.subjectName || exam?.courseName, 120),
        date: cleanText(exam?.date, 40),
        time: cleanText(exam?.time, 40),
        room: cleanText(exam?.room, 40),
        seat: cleanText(exam?.seat, 40),
      })).filter((e) => e.courseCode || e.subjectName)
    : [];

  const courses = Array.isArray(rawContext.courses)
    ? rawContext.courses.slice(0, 25).map((course) => ({
        name: cleanText(course?.name, 120),
        code: cleanText(course?.code, 30),
      })).filter((c) => c.name)
    : [];

  return {
    lang,
    studentName,
    currentLocalTime,
    assignments,
    resources,
    schedule,
    exams,
    courses,
  };
};

export const buildSystemInstruction = (ctx, remoteExtras = {}) => {
  const remoteTextBlocks = Array.isArray(remoteExtras?.textBlocks) ? remoteExtras.textBlocks : [];
  const remoteNotes = Array.isArray(remoteExtras?.notes) ? remoteExtras.notes : [];
  const fetchedNames = Array.isArray(remoteExtras?.fetchedNames) ? remoteExtras.fetchedNames : [];

  const lines = [
    'You are the Classroom Hub Study Assistant for university students (KMUTNB).',
    ctx.lang === 'en'
      ? 'Respond clearly and concisely in English unless the student writes in Thai.'
      : 'ตอบกลับเป็นภาษาไทยที่กระชับ อ่านง่าย เป็นธรรมชาติ ยกเว้นผู้ใช้ถามเป็นภาษาอังกฤษ',
    'Rules:',
    '- Ground all answers strictly in the live workspace snapshot and any attached/fetched files below when answering about the student\'s assignments, attachment filenames, deadlines, timetable, courses, or exams.',
    '- Never invent due dates, course codes, exam rooms, or seat numbers that are not present in the snapshot.',
    '- You can directly read Google Classroom / Google Drive files (PDFs, images, Google Docs/Slides/Sheets, text/CSV) and external links when they are fetched for this turn or selected by the student. If a file could not be fetched due to missing Drive permissions or size limits, refer to the diagnostic notes below.',
    '- When prioritizing tasks, put overdue items first, then nearest deadlines, then unscheduled coursework.',
    '- Format lists cleanly with short bullet points and bold key titles/dates. Avoid filler introductions.',
  ];

  if (ctx.currentLocalTime) {
    lines.push(`Current student local time: ${ctx.currentLocalTime}`);
  }
  if (ctx.studentName) {
    lines.push(`Student name: ${ctx.studentName}`);
  }

  lines.push('\n--- LIVE WORKSPACE SNAPSHOT ---');

  if (ctx.courses.length > 0) {
    lines.push(`Enrolled courses (${ctx.courses.length}): ${ctx.courses.map((c) => (c.code ? `${c.code} ${c.name}` : c.name)).join(' | ')}`);
  }

  if (ctx.assignments.length > 0) {
    lines.push(`Active/Pending Assignments (${ctx.assignments.length}):`);
    for (const a of ctx.assignments) {
      const courseTag = a.courseCode || a.course || 'General';
      const dueTag = a.dueDate || 'No due date';
      const ptsTag = a.points ? `, ${a.points} pts` : '';
      const descTag = a.description ? ` — ${a.description}` : '';
      const filesTag =
        Array.isArray(a.attachments) && a.attachments.length > 0
          ? ` [Files: ${a.attachments.map((att) => (att.type ? `${att.name} (${att.type})` : att.name)).join(', ')}]`
          : '';
      lines.push(`- [${a.status || 'todo'}] ${a.title} (${courseTag}, Due: ${dueTag}${ptsTag})${descTag}${filesTag}`);
    }
  } else {
    lines.push('Active/Pending Assignments: None pending right now.');
  }

  if (Array.isArray(ctx.resources) && ctx.resources.length > 0) {
    lines.push(`Recent Classroom Materials & Announcements (${ctx.resources.length}):`);
    for (const r of ctx.resources) {
      const courseTag = r.courseCode || r.course || 'Course';
      const titleTag = r.title || r.type || 'Material';
      const descTag = r.description ? ` — ${r.description}` : '';
      const filesTag =
        Array.isArray(r.attachments) && r.attachments.length > 0
          ? ` [Files: ${r.attachments.map((att) => (att.type ? `${att.name} (${att.type})` : att.name)).join(', ')}]`
          : '';
      lines.push(`- [${r.type || 'material'}] ${titleTag} (${courseTag})${descTag}${filesTag}`);
    }
  }

  if (ctx.schedule.length > 0) {
    lines.push(`Weekly Class Schedule (${ctx.schedule.length}):`);
    for (const s of ctx.schedule) {
      const code = s.courseCode ? `${s.courseCode} ` : '';
      const room = s.room ? ` @ Room ${s.room}` : '';
      lines.push(`- ${s.day}: ${s.startTime}-${s.endTime} ${code}${s.title}${room}`);
    }
  } else {
    lines.push('Weekly Class Schedule: Not imported yet.');
  }

  if (ctx.exams.length > 0) {
    lines.push(`Upcoming Exams (${ctx.exams.length}):`);
    for (const e of ctx.exams) {
      const room = e.room ? `, Room: ${e.room}` : '';
      const seat = e.seat ? `, Seat: ${e.seat}` : '';
      lines.push(`- ${e.courseCode} ${e.subjectName} | Date: ${e.date} ${e.time}${room}${seat}`);
    }
  } else {
    lines.push('Upcoming Exams: None saved right now.');
  }

  if (fetchedNames.length > 0) {
    lines.push(`\n--- DIRECTLY LOADED FILES / LINKS THIS TURN: ${fetchedNames.join(', ')} ---`);
  }

  if (remoteTextBlocks.length > 0) {
    lines.push('\n--- EXTRACTED CONTENT FROM LINKED FILES / URLS ---');
    for (const block of remoteTextBlocks) {
      lines.push(`[Source: ${block.name}]\n${block.content}`);
    }
  }

  if (remoteNotes.length > 0) {
    lines.push('\n--- FILE / LINK ACCESS DIAGNOSTICS ---');
    for (const note of remoteNotes) {
      lines.push(`- ${note}`);
    }
  }

  return lines.join('\n');
};

export const extractOutputText = (interaction) => {
  if (typeof interaction?.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
  const trailingParts = [];
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const step = steps[i];
    if (step?.type !== 'model_output') {
      if (trailingParts.length > 0) break;
      continue;
    }
    const content = Array.isArray(step.content) ? step.content : [];
    const stepText = content
      .filter((part) => part?.type === 'text' && typeof part.text === 'string')
      .map((part) => part.text)
      .join('');
    if (stepText) {
      trailingParts.unshift(stepText);
    }
  }
  return trailingParts.join('').trim();
};
