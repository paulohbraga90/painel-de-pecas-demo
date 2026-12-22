// Datas são strings AAAA-MM-DD no fuso local; contas feitas em UTC para não sofrer com fuso.
(function () {
  const paraUTC = iso => { const [a, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(a, m - 1, d)); };
  const deUTC = data => data.toISOString().slice(0, 10);
  const maisDias = (iso, n) => { const d = paraUTC(iso); d.setUTCDate(d.getUTCDate() + n); return deUTC(d); };
  const dois = n => String(n).padStart(2, '0');

  function hojeISO(d = new Date()) { return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`; }
  function formatar(iso) { return iso ? iso.split('-').reverse().join('/') : ''; }

  // Páscoa gregoriana (Meeus).
  function pascoa(ano) {
    const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
    const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
    const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const resto = h + l - 7 * m + 114;
    return `${ano}-${dois(Math.floor(resto / 31))}-${dois(resto % 31 + 1)}`;
  }

  // Guardados por ano: a contagem de atraso consulta a lista a cada dia.
  const porAno = new Map();
  function feriadosNacionais(ano) {
    if (!porAno.has(ano)) {
      const fixos = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'];
      porAno.set(ano, [...fixos.map(f => `${ano}-${f}`), maisDias(pascoa(ano), -2)].sort());
    }
    return porAno.get(ano);
  }

  function ehDiaUtil(iso, locais) {
    const semana = paraUTC(iso).getUTCDay();
    return semana !== 0 && semana !== 6 && !locais.includes(iso) && !feriadosNacionais(+iso.slice(0, 4)).includes(iso);
  }

  function somarDiasUteis(iso, n, locais) {
    let dia = iso;
    for (let faltam = n; faltam > 0;) {
      dia = maisDias(dia, 1);
      if (ehDiaUtil(dia, locais)) faltam--;
    }
    return dia;
  }

  function diasUteisEntre(a, b, locais) {
    let total = 0;
    for (let dia = maisDias(a, 1); dia <= b; dia = maisDias(dia, 1)) if (ehDiaUtil(dia, locais)) total++;
    return total;
  }

  function diasCorridos(a, b) { return Math.round((paraUTC(b) - paraUTC(a)) / 86400000); }

  // Confere o formato e se o dia existe (30/02 não passa).
  const dataValida = iso => /^\d{4}-\d{2}-\d{2}$/.test(iso || '') && deUTC(paraUTC(iso)) === iso;

  const api = { dataValida, hojeISO, formatar, feriadosNacionais, ehDiaUtil, somarDiasUteis, diasUteisEntre, diasCorridos };
  (globalThis.Painel ||= {}).dias = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
