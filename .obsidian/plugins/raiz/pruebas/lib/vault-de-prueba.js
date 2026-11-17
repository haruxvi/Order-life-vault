// Un vault mínimo y desechable. Las pruebas de boveda trabajan aquí: no leen ni tocan las notas de nadie.
const fs = require('fs');
const path = require('path');

exports.crearVault = (dir) => {
  const w = (rel, txt) => {
    const p = path.join(dir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, txt);
  };
  w('.obsidian/app.json', '{}'); // así boveda lo reconoce como vault
  w('AGENTS.md', '# Reglas\n');
  w('00 Dashboard/Inicio.md', '# Inicio\n[[Empuje]] · [[Informática]]\n');
  w('01 Diario/2026/10-octubre/2026-10-19-lunes.md', '---\ntipo: diaria\ndate: 2026-10-19\n---\n# Lunes\n- Entrené empuje y estudié redes.\n');
  w('08 Académico/Estudio/Informática.md', '---\ntipo: estudio\nclase: area\n---\n# Informática\n');
  w('08 Académico/Estudio/Notas de clase.md', '---\ntipo: estudio\nclase: coleccion\npadre: "[[Informática]]"\n---\n# Notas de clase\n');
  w('09 Entrenamiento/Rutinas/Empuje.md', '---\ntipo: rutina\nentreno: Empuje\n---\n# Empuje\n\n## Ejercicios\n- Press banca: 4x8 @ 60kg\n- Press militar: 3x8 @ 35kg\n- Fondos: 3x10\n');
  w('13 Wiki/Wiki.md', '---\ntipo: wiki-sistema\n---\n# Wiki\n');
  w('13 Wiki/Registro.md', '# Registro de la wiki\n\n## [2026-10-26] edición | Se crea la wiki\nPáginas: [[Wiki]]\n');
};
