import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Employee, Plan, School, Supervision } from '../types/domain';
import { escapeIcsText, sanitizeSpreadsheetCell } from './security';

async function loadLogoBase64(): Promise<string | null> {
  try {
    const res = await fetch('/nsslp-logo.jpg');
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Generates an official PDF Assignment Schedule Letter for a selected official (PRD Section 9).
 */
export async function exportOfficialAssignmentPdf(params: {
  official: Employee;
  plan: Plan;
  supervisions: Supervision[];
  schoolsMap: Map<string, School>;
  employeesMap: Map<string, Employee>;
}) {
  const { official, plan, supervisions, schoolsMap, employeesMap } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const logoData = await loadLogoBase64();

  if (logoData) {
    doc.addImage(logoData, 'JPEG', 14, 10, 22, 22);
  }

  doc.setFontSize(11);
  doc.setTextColor(15, 61, 115);
  doc.text('MINISTRY OF EDUCATION, SRI LANKA', 40, 16);
  doc.setFontSize(13);
  doc.text('National Schools Branch (NSB) — NSSLP Supervision Schedule', 40, 22);
  doc.setFontSize(9);
  doc.setTextColor(80, 90, 100);
  doc.text(`Plan: ${plan.name} (v${plan.version}) | Generated: ${new Date().toISOString().slice(0, 10)}`, 40, 28);

  doc.setDrawColor(46, 139, 87);
  doc.setLineWidth(0.6);
  doc.line(14, 35, 196, 35);

  doc.setFontSize(10);
  doc.setTextColor(20, 20, 20);
  doc.text(`Official Name: ${official.name}`, 14, 43);
  doc.text(`Designation / Grade: ${official.designation} (${official.grade})`, 14, 49);
  doc.text(`Division / Branch: ${official.division} — ${official.branch}`, 14, 55);
  doc.text(`Employee No: ${official.employeeNo}`, 14, 61);

  const myVisits = supervisions
    .filter((s) => s.officials.some((o) => o.employeeId === official.id))
    .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate));

  const rows = myVisits.map((sup) => {
    const sch = schoolsMap.get(sup.schoolId);
    const myRole = sup.officials.find((o) => o.employeeId === official.id)?.role ?? 'member';
    const teamStr = sup.officials
      .map((o) => {
        const member = employeesMap.get(o.employeeId);
        return `${member?.name ?? o.employeeId} (${o.role.toUpperCase()})`;
      })
      .join(', ');
    return [
      sup.plannedDate,
      sch ? `${sch.name}\n(Census: ${sch.censusNo})` : sup.schoolId,
      sch ? `${sch.districtName} / ${sch.provinceName}\n${sch.address}` : '',
      myRole.toUpperCase(),
      teamStr,
    ];
  });

  autoTable(doc, {
    startY: 67,
    head: [['Date', 'School', 'District / Province / Address', 'Role', 'Supervision Team']],
    body: rows,
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 61, 115], textColor: 255 },
    alternateRowStyles: { fillColor: [244, 247, 250] },
  });

  doc.save(`NSSLP_Schedule_${official.employeeNo}_v${plan.version}.pdf`);
}

/**
 * Generates an RFC 5545 .ics calendar file for an official's scheduled visits (PRD Section 9).
 */
export function exportOfficialIcs(params: {
  official: Employee;
  plan: Plan;
  supervisions: Supervision[];
  schoolsMap: Map<string, School>;
}) {
  const { official, plan, supervisions, schoolsMap } = params;
  const myVisits = supervisions.filter((s) =>
    s.officials.some((o) => o.employeeId === official.id),
  );

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MOE Sri Lanka//Bridge of Trust NSSLP//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  for (const sup of myVisits) {
    const sch = schoolsMap.get(sup.schoolId);
    const dt = sup.plannedDate.replace(/-/g, '');
    const myRole = sup.officials.find((o) => o.employeeId === official.id)?.role ?? 'member';
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${sup.id}-${official.employeeNo}@nsslp.moe.gov.lk`);
    lines.push(`DTSTAMP:${stamp}`);
    lines.push(`DTSTART;VALUE=DATE:${dt}`);
    lines.push(`SUMMARY:${escapeIcsText(`NSSLP Supervision (${myRole.toUpperCase()}): ${sch?.name ?? sup.schoolId}`)}`);
    lines.push(
      `LOCATION:${escapeIcsText(sch ? `${sch.address}, ${sch.districtName}, ${sch.provinceName}` : '')}`,
    );
    lines.push(
      `DESCRIPTION:${escapeIcsText(`Plan: ${plan.name} v${plan.version} | Census No: ${sch?.censusNo ?? ''} | Tier: ${sup.tier}`)}`,
    );
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  triggerDownload(blob, `NSSLP_Calendar_${official.employeeNo}.ics`);
}

/**
 * Generates Master Excel Workbook (all officials x all visits) with formula-injection protection.
 */
export async function exportMasterExcel(params: {
  plan: Plan;
  supervisions: Supervision[];
  schoolsMap: Map<string, School>;
  employeesMap: Map<string, Employee>;
}) {
  const { plan, supervisions, schoolsMap, employeesMap } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Bridge of Trust (NSSLP) — Ministry of Education';
  wb.created = new Date();

  const ws = wb.addWorksheet('Master Supervision Plan');
  ws.columns = [
    { header: 'Planned Date', key: 'date', width: 14 },
    { header: 'Census No', key: 'censusNo', width: 12 },
    { header: 'School Name', key: 'schoolName', width: 34 },
    { header: 'District', key: 'district', width: 16 },
    { header: 'Province', key: 'province', width: 16 },
    { header: 'Tier', key: 'tier', width: 8 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Lead Official', key: 'lead', width: 28 },
    { header: 'Team Members', key: 'members', width: 42 },
    { header: 'Divisions / Branches', key: 'divisions', width: 36 },
    { header: 'Travel (km)', key: 'km', width: 12 },
    { header: 'Rationale / Notes', key: 'reason', width: 36 },
  ];

  const headerRow = ws.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F3D73' } };

  for (const sup of supervisions) {
    const sch = schoolsMap.get(sup.schoolId);
    const leadOff = sup.officials.find((o) => o.role === 'lead');
    const leadEmp = leadOff ? employeesMap.get(leadOff.employeeId) : undefined;
    const teamEmps = sup.officials
      .map((o) => employeesMap.get(o.employeeId))
      .filter((e): e is Employee => Boolean(e));

    ws.addRow({
      date: sanitizeSpreadsheetCell(sup.plannedDate),
      censusNo: sanitizeSpreadsheetCell(sch?.censusNo ?? ''),
      schoolName: sanitizeSpreadsheetCell(sch?.name ?? sup.schoolId),
      district: sanitizeSpreadsheetCell(sch?.districtName ?? ''),
      province: sanitizeSpreadsheetCell(sch?.provinceName ?? ''),
      tier: sanitizeSpreadsheetCell(sup.tier),
      status: sanitizeSpreadsheetCell(sup.status),
      lead: sanitizeSpreadsheetCell(leadEmp ? `${leadEmp.name} (${leadEmp.designation})` : ''),
      members: sanitizeSpreadsheetCell(teamEmps.map((e) => `${e.name} [${e.employeeNo}]`).join('; ')),
      divisions: sanitizeSpreadsheetCell(teamEmps.map((e) => `${e.division}/${e.branch}`).join('; ')),
      km: sup.estimatedTravelKm,
      reason: sanitizeSpreadsheetCell(sup.overrideNote || sup.reasonText),
    });
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, `NSSLP_Master_Schedule_${plan.name}_v${plan.version}.xlsx`);
}
