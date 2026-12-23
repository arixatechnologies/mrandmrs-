export function csvContent(rows:unknown[][]) {
  return "\uFEFF"+rows.map(row=>row.map(cell=>{let text=String(cell??"");if(/^[=+@\-\t\r]/.test(text))text="'"+text;return `"${text.replaceAll('"','""')}"`;}).join(",")).join("\r\n");
}
export function downloadCsv(filename:string,rows:unknown[][]) {
  const url=URL.createObjectURL(new Blob([csvContent(rows)],{type:"text/csv;charset=utf-8"}));
  const link=document.createElement("a");link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function parseCsv(text:string) {
  text=text.replace(/^\uFEFF/,"");
  const rows:string[][]=[];let row:string[]=[];let value="";let quoted=false;
  for(let i=0;i<text.length;i++) {
    const char=text[i];
    if(char==='"') {if(quoted&&text[i+1]==='"'){value+='"';i++;}else quoted=!quoted;}
    else if(char===","&&!quoted){row.push(value);value="";}
    else if((char==="\n"||char==="\r")&&!quoted){if(char==="\r"&&text[i+1]==="\n")i++;row.push(value);if(row.some(cell=>cell.trim()))rows.push(row);row=[];value="";}
    else value+=char;
  }
  if(quoted)throw new Error("CSV contains an unclosed quote.");
  row.push(value);if(row.some(cell=>cell.trim()))rows.push(row);return rows;
}
