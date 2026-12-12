import { checkExcelText, projectExcelSnapshot, weeklyCellKinds } from './excel-snapshot.js';
import { packExcelZip } from './excel-zip.js';

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const mainNS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const pkgNS = 'http://schemas.openxmlformats.org/package/2006';
const relNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const defaultInk = '2B2336';

function escaped(value) {
  return String(value).replaceAll('&','&amp;').replaceAll('<','&lt;')
    .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll('\r','&#13;');
}

function cellText(value) {
  // In OOXML, a literal "_xNNNN_" must not turn into a control code at read time.
  return escaped(checkExcelText(value,'текст ячейки').replace(/_x[0-9a-f]{4}_/gi, token => '_x005F_'+token.slice(1)));
}

function columnName(column) {
  let name = '';
  for (; column > 0; column = Math.floor((column-1)/26)) {
    name = String.fromCharCode(65+(column-1)%26)+name;
  }
  return name;
}

function cell(address, value, style = 0) {
  const attrs = `r="${address}"${style ? ` s="${style}"` : ''}`;
  if (value === null || value === undefined) return style ? `<c ${attrs}/>` : '';
  if (typeof value === 'boolean') return `<c ${attrs} t="b"><v>${Number(value)}</v></c>`;
  if (typeof value === 'number') return `<c ${attrs} t="n"><v>${value}</v></c>`;
  return `<c ${attrs} t="inlineStr"><is><t xml:space="preserve">${cellText(value)}</t></is></c>`;
}

function rowXml(index, cells, height) {
  return `<row r="${index}"${height ? ` ht="${height}" customHeight="1"` : ''}>${cells.join('')}</row>`;
}

function spanHeight(value, width, minimum = 20) {
  const lines = String(value ?? '').split(/\r\n|[\n\r]/).reduce((n,s) => n+Math.max(1,Math.ceil([...s].length/width)),0);
  return Math.min(396,Math.max(minimum,lines*14+7));
}

function registry(initial) {
  const values = [...initial], ids = new Map(values.map((value,index) => [JSON.stringify(value),index]));
  return {
    values,
    id(value) {
      const key = JSON.stringify(value);
      if (!ids.has(key)) { ids.set(key,values.length); values.push(value); }
      return ids.get(key);
    }
  };
}

class Styles {
  constructor() {
    this.fonts = registry([{}]);
    this.fills = registry([['none'],['gray125']]);
    this.borders = registry([{}]);
    this.xfs = registry([[0,0,0,0,{}]]);
  }
  get({font={}, fill, strip, left, right, top, bottom, format=0, align={}} = {}) {
    const fontId = this.fonts.id(font);
    const fillId = fill ? this.fills.id(strip ? ['bottomStrip',fill,strip] : ['solid',fill]) : 0;
    const borderId = left || right || top || bottom ? this.borders.id({left,right,top,bottom}) : 0;
    return this.xfs.id([fontId,fillId,borderId,format,align]);
  }
  toXml() {
    const color = value => `<color rgb="FF${value}"/>`;
    const font = ({size=10, bold=false, ink=defaultInk, italic=false}) =>
      `<font>${bold?'<b/>':''}${italic?'<i/>':''}<sz val="${size}"/>${color(ink)}<name val="Arial"/><family val="2"/></font>`;
    const fill = ([pattern,fg,bg]) => {
      if (pattern==='bottomStrip') {
        // A near-discontinuous transition separates the grey strip from the work fill.
        const stops=[[0,fg],[0.79,fg],[0.80,bg],[1,bg]].map(([position,ink])=>
          `<stop position="${position}">${color(ink)}</stop>`).join('');
        return '<fill><gradientFill type="linear" degree="90">'+stops+'</gradientFill></fill>';
      }
      return `<fill><patternFill patternType="${pattern}">${fg ? `<fgColor rgb="FF${fg}"/>` : ''}</patternFill></fill>`;
    };
    const border = option => {
      const edge = (name,value) => value ? `<${name} style="${value[0]}">${color(value[1])}</${name}>` : `<${name}/>`;
      return `<border>${edge('left',option.left)}${edge('right',option.right)}${edge('top',option.top)}${edge('bottom',option.bottom)}<diagonal/></border>`;
    };
    const xf = ([f,p,b,n,a]) => {
      const attrs = Object.entries(a).map(([k,v]) => ` ${k}="${v}"`).join('');
      return `<xf numFmtId="${n}" fontId="${f}" fillId="${p}" borderId="${b}" xfId="0"${f?' applyFont="1"':''}${p?' applyFill="1"':''}${b?' applyBorder="1"':''}${n?' applyNumberFormat="1"':''}${attrs?` applyAlignment="1"><alignment${attrs}/></xf>`:'/>'}`;
    };
    const list = (name,items,generate) => `<${name} count="${items.length}">${items.map(generate).join('')}</${name}>`;
    if (this.xfs.values.length > 64000) throw Error('Книга превысила предел форматов Excel');
    return xml+`<styleSheet xmlns="${mainNS}"><numFmts count="2"><numFmt numFmtId="164" formatCode="dd.mm.yyyy"/><numFmt numFmtId="165" formatCode="dd.mm.yy &quot;Нераб.&quot;"/></numFmts>`
      +list('fonts',this.fonts.values,font)+list('fills',this.fills.values,fill)+list('borders',this.borders.values,border)
      +'<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
      +list('cellXfs',this.xfs.values,xf)+'<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  }
}

const centered = {vertical:'center',horizontal:'center'};
const wrap = {vertical:'center',wrapText:1};
const grid = ['hair','E8E4EC'];
const monthEdge = ['thin','B3A7C2'];
const blockEdge = ['thin','D0C3D9'];
const workOutline = ['thin','000000'];
const releaseEdge = ['thick','C62828'];
const closedFill = 'E4E3E8';
const vacationStrip = '90939D';
const months = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];

function sheetStart(periodCount,width,labelColumns) {
  const firstPeriod=columnName(labelColumns+1);
  const competenceWidth=labelColumns===3?'<col min="3" max="3" width="29" customWidth="1"/>':'';
  return xml+`<worksheet xmlns="${mainNS}"><sheetPr><tabColor rgb="FF59476F"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0" tabSelected="1"><pane xSplit="${labelColumns}" ySplit="3" topLeftCell="${firstPeriod}4" activePane="bottomRight" state="frozen"/><selection pane="topRight" activeCell="${firstPeriod}1" sqref="${firstPeriod}1"/><selection pane="bottomLeft" activeCell="A4" sqref="A4"/><selection pane="bottomRight" activeCell="${firstPeriod}4" sqref="${firstPeriod}4"/></sheetView></sheetViews>`
    + `<sheetFormatPr defaultRowHeight="19"/><cols><col min="1" max="1" width="44" customWidth="1"/><col min="2" max="2" width="23" customWidth="1"/>${competenceWidth}<col min="${labelColumns+1}" max="${periodCount+labelColumns}" width="${width}" customWidth="1"/></cols><sheetData>`;
}

function sheetEnd(merges) {
  return `</sheetData><mergeCells count="${merges.length}">${merges.map(ref=>`<mergeCell ref="${ref}"/>`).join('')}</mergeCells></worksheet>`;
}

function mixWhite(color) {
  return color.match(/../g).map(hex => Math.round(0.35*parseInt(hex,16)+0.65*255).toString(16).padStart(2,'0')).join('').toUpperCase();
}

function businessLegend(tasks) {
  const kinds = new Set(tasks.flatMap(task=>task.rows.map(row=>row.kind)));
  const bands = ['Цвет — работа','серый — отпуск','серая полоса — работа и отпуск','«Нераб.» — нерабочая неделя'];
  if (kinds.has('deadline')) bands.push('светлая полоса — срок задачи');
  if (tasks.some(task=>task.release)) bands.push('красная граница — релиз');
  return 'Недели Пн–Вс, месяц по понедельнику. '+bands.join(' · ')+'.';
}

function monthHeaders(weeks, columns, style, merges) {
  const cells = [];
  for (let start=0;start<weeks.length;) {
    const month = weeks[start].month;
    let end=start+1;
    while (end<weeks.length && weeks[end].month===month) end++;
    const left=columns[start]+'2';
    if (end-start>1) merges.push(left+':'+columns[end-1]+'2');
    cells.push(cell(left,months[Number(month.slice(5,7))-1]+' '+month.slice(0,4),style));
    for (let i=start+1;i<end;i++) cells.push(cell(columns[i]+'2',null,style));
    start=end;
  }
  return cells;
}

function bandCells(item, color, weeks, columns, iRow, styles, blockLast, releaseIndex, merges) {
  const kinds=item?weeklyCellKinds(item,weeks):weeks.map(week=>week.closed?'closed':null);
  const isBand=kind=>kind==='work'||kind==='workVacation'||kind==='deadline';
  let segmentStart=0;
  const stylesByKind=new Map();
  return weeks.map((week,i)=>{
    const kind=kinds[i];
    const startMonth=!i||week.month!==weeks[i-1].month;
    const firstBand=isBand(kind)&&!isBand(kinds[i-1]);
    const lastBand=isBand(kind)&&!isBand(kinds[i+1]);
    const released=i===releaseIndex;
    if (i===0||kinds[i-1]!==kind||i-1===releaseIndex) segmentStart=i;
    if (isBand(kind)&&i>segmentStart&&(released||kind!==kinds[i+1])) {
      merges.push(columns[segmentStart]+iRow+':'+columns[i]+iRow);
    }
    const key=`${kind}/${startMonth}/${firstBand}/${lastBand}/${released}`;
    let style=stylesByKind.get(key);
    if (style===undefined) {
      if (isBand(kind)) {
        style=styles.get({
          fill:kind==='deadline'?mixWhite(color):color,
          strip:kind==='workVacation'?vacationStrip:undefined,
          top:workOutline,bottom:workOutline,
          left:firstBand?workOutline:undefined,right:released?releaseEdge:lastBand?workOutline:undefined
        });
      } else {
        const fill = kind==='closed' ? closedFill : kind==='vacation' ? 'D8DAE2' : undefined;
        style=styles.get({left:startMonth?monthEdge:grid,bottom:blockLast?blockEdge:grid,
          right:released?releaseEdge:undefined,fill});
      }
      stylesByKind.set(key,style);
    }
    return cell(columns[i]+iRow,null,style);
  });
}

function roadmapXml(plan, styles) {
  const {weeks,tasks}=plan;
  const columns=weeks.map((_,i)=>columnName(i+plan.labelColumns+1));
  const legacy=plan.scale==='week'&&plan.detailed;
  const labels={day:'Календарные дни',week:'Недели Пн–Вс',half:'Полмесяца: 1–15 и 16–конец',month:'Календарные месяцы'};
  const legend=legacy?businessLegend(tasks):[
    labels[plan.scale],
    tasks.some(t=>t.rows.some(r=>r.kind==='work'))?'цвет — работа':null,
    tasks.some(t=>t.rows.some(r=>r.vacations?.length))?'серый — отпуск; полоса — работа и отпуск':null,
    tasks.some(t=>t.rows.some(r=>r.kind==='deadline'))?'светлая полоса — срок задачи':null,
    weeks.some(p=>p.closed)?'серый фон — нерабочий период':null,
    tasks.some(t=>t.release)?'красная граница — релиз':null
  ].filter(Boolean).join(' · ');
  const legendEnd=columns[Math.min(11,weeks.length-1)]+'1';
  const legendStart=columns[0]+'1';
  const merges=['A1:'+columnName(plan.labelColumns)+'1'];
  if (legendEnd!==legendStart) merges.push(legendStart+':'+legendEnd);
  const title=styles.get({font:{size:15,bold:true},align:wrap});
  const note=styles.get({font:{ink:'544B5D'},align:wrap});
  const month=styles.get({fill:'E5DDF0',font:{bold:true},align:centered});
  const heading=styles.get({fill:'59476F',font:{ink:'FFFFFF',bold:true},align:centered});
  const rangeStart=sheetStart(weeks.length,plan.scale==='day'?7:16,plan.labelColumns);
  const rows=[
    rowXml(1,[cell('A1',plan.name,title),cell(legendStart,legend,note)],
      Math.max(spanHeight(plan.name,plan.detailed?88:63,27),spanHeight(legend,Math.min(12,weeks.length)*14,27))),
    rowXml(2,[cell('A2',null,month),cell('B2',null,month),plan.detailed?cell('C2',null,month):'',...monthHeaders(weeks,columns,month,merges)],24),
    rowXml(3,[cell('A3','Задача',heading),cell('B3','Команда',heading),plan.detailed?cell('C3','Компетенция',heading):'',...weeks.map((week,i)=>{
      const left=!i||weeks[i-1].month!==week.month?monthEdge:undefined;
      const style=styles.get(week.closed
        ? {fill:closedFill,font:{ink:'4A4652',bold:true},format:165,align:centered,left}
        : {fill:'59476F',font:{ink:'FFFFFF',bold:true},format:164,align:centered,left});
      const text=plan.scale==='half'?Number(week.start.slice(8))+'–'+Number(week.end.slice(8)):
        plan.scale==='day'?week.start.slice(8):plan.scale==='month'?week.month:null;
      return cell(columns[i]+'3',text??week.serial,style);
    })],23)
  ];
  if (!tasks.length) rows.push(rowXml(4,[cell('A4','Задач нет',note),...bandCells(null,null,weeks,columns,4,styles,false,-1,merges)],23));
  let number=4;
  for (const task of tasks) {
    const first=number, last=first+task.rows.length-1, color=task.color.slice(1).toUpperCase();
    if (last>first) merges.push(`A${first}:A${last}`);
    if (task.team&&last>first) merges.push(`B${first}:B${last}`);
    const releaseIndex=task.release ? weeks.findIndex(week=>week.start<=task.release&&task.release<=week.end) : -1;
    const heights=task.rows.map(item=>spanHeight(item.competence,26,20));
    const teamHeight=heights.reduce((sum,value)=>sum+value,0);
    if (task.team) heights[0]+=Math.max(0,spanHeight(task.team,20,20)-teamHeight);
    const blockHeight=heights.reduce((sum,value)=>sum+value,0);
    heights[0]+=Math.max(0,spanHeight(task.name,40,20)-blockHeight);
    const taskStyle=styles.get({font:{bold:true},fill:mixWhite(color),align:wrap,bottom:blockEdge});
    const teamStyle=styles.get({align:wrap,bottom:blockEdge});
    for (const [index,item] of task.rows.entries()) {
      const isLast=number===last;
      const competenceStyle=styles.get({align:wrap,bottom:isLast?blockEdge:grid});
      rows.push(rowXml(number,[
        cell('A'+number,number===first?task.name:null,taskStyle),
        cell('B'+number,number===first?task.team||null:null,teamStyle),
        plan.detailed?cell('C'+number,item.competence,competenceStyle):'',
        ...bandCells(item,color,weeks,columns,number,styles,isLast,releaseIndex,merges)
      ],heights[index]));
      number++;
    }
  }
  return rangeStart+rows.join('')+sheetEnd(merges);
}

function relationships(items) {
  return xml+`<Relationships xmlns="${pkgNS}/relationships">`+items.map(([id,type,target])=>
    `<Relationship Id="${id}" Type="${relNS}/${type}" Target="${target}"/>`).join('')+'</Relationships>';
}

function* workbookParts(plan) {
  const styles = new Styles();
  yield ['[Content_Types].xml',xml+`<Types xmlns="${pkgNS}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>`
    + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
    + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
    + '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'];
  yield ['_rels/.rels',relationships([['rId1','officeDocument','xl/workbook.xml']])];
  yield ['xl/workbook.xml',xml+`<workbook xmlns="${mainNS}" xmlns:r="${relNS}"><workbookPr date1904="0"/><bookViews><workbookView activeTab="0"/></bookViews><sheets><sheet name="Роадмап" sheetId="1" r:id="rId1"/></sheets></workbook>`];
  yield ['xl/_rels/workbook.xml.rels',relationships([['rId1','worksheet','worksheets/sheet1.xml'],['rId2','styles','styles.xml']])];
  yield ['xl/worksheets/sheet1.xml',roadmapXml(plan,styles)];
  yield ['xl/styles.xml',styles.toXml()];
}

export async function buildRoadmapXlsx(roadmap,options) {
  const plan=projectExcelSnapshot(roadmap,options);
  const bytes=await packExcelZip(workbookParts(plan));
  const stamp=plan.exportedAt.replace(/[-:]/g,'').replace('T','-').replace('Z','');
  return {bytes,filename:`rm-x-roadmap-${stamp}.xlsx`,mime:XLSX_MIME,sheetCount:1,logicalCells:plan.logicalCells};
}
