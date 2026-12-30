// Juez de Java: el propio javac dice a qué definición apunta cada llamada.
//   java Juez.java <carpeta>
import com.sun.source.tree.*;
import com.sun.source.util.*;
import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.stream.*;
import javax.lang.model.element.*;
import javax.lang.model.type.*;
import javax.tools.*;

public class Juez {
  static class Def {
    String archivo, nombre, clase;
    long linea;
    ExecutableElement e;
    List<String> llamadas = new ArrayList<>(), dudosas = new ArrayList<>();
  }

  static String cita(String s) {
    return "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
  }

  public static void main(String[] a) throws Exception {
    Path raiz = Path.of(a[0]).toRealPath();
    List<Path> fs;
    try (Stream<Path> s = Files.walk(raiz)) {
      fs = s.filter(p -> p.toString().endsWith(".java") && !p.endsWith("module-info.java") && !p.endsWith("package-info.java")).sorted().collect(Collectors.toList());
    }
    JavaCompiler c = ToolProvider.getSystemJavaCompiler();
    StandardJavaFileManager fm = c.getStandardFileManager(d -> {}, null, null);
    JavacTask t = (JavacTask) c.getTask(new PrintWriter(Writer.nullWriter()), fm, d -> {}, List.of("-proc:none", "-Xlint:none", "-XDshould-stop.ifError=FLOW", "-Xmaxerrs", "1"), null, fm.getJavaFileObjectsFromPaths(fs));
    List<CompilationUnitTree> us = new ArrayList<>();
    for (CompilationUnitTree u : t.parse()) us.add(u);
    try {
      t.analyze();
    } catch (Throwable e) {
      System.err.println("analyze: " + e);
    }
    Trees trees = Trees.instance(t);
    SourcePositions pos = trees.getSourcePositions();
    var tipos = t.getTypes();
    Map<Element, Def> defs = new LinkedHashMap<>();
    Map<String, List<Def>> porNombre = new HashMap<>();
    for (CompilationUnitTree u : us) {
      String rel = raiz.relativize(Path.of(u.getSourceFile().toUri())).toString();
      new TreePathScanner<Void, Void>() {
        @Override public Void visitMethod(MethodTree m, Void v) {
          Element e = trees.getElement(getCurrentPath());
          if (e instanceof ExecutableElement x && !m.getName().contentEquals("<init>")) {
            Def d = new Def();
            d.archivo = rel;
            d.nombre = m.getName().toString();
            d.clase = x.getEnclosingElement().getSimpleName().toString();
            // la línea del nombre: la del tipo que devuelve, o la primera donde aparece
            long p = m.getReturnType() == null ? pos.getStartPosition(u, m) : pos.getEndPosition(u, m.getReturnType());
            d.linea = u.getLineMap().getLineNumber(Math.max(0, p));
            d.e = x;
            defs.put(e, d);
            porNombre.computeIfAbsent(d.nombre, k -> new ArrayList<>()).add(d);
          }
          return super.visitMethod(m, v);
        }
      }.scan(u, null);
    }
    for (CompilationUnitTree u : us) {
      String rel = raiz.relativize(Path.of(u.getSourceFile().toUri())).toString();
      LineMap lm = u.getLineMap();
      CharSequence txt = u.getSourceFile().getCharContent(true);
      new TreePathScanner<Void, Void>() {
        @Override public Void visitMethodInvocation(MethodInvocationTree i, Void v) {
          ExpressionTree s = i.getMethodSelect();
          String n = s instanceof MemberSelectTree m ? m.getIdentifier().toString() : s instanceof IdentifierTree x ? x.getName().toString() : "";
          List<Def> suyas = porNombre.get(n);
          if (suyas != null) {
            Element e = trees.getElement(new TreePath(getCurrentPath(), s));
            long fin = pos.getEndPosition(u, s);
            long l = lm.getLineNumber(Math.max(0, fin - 1)), l0 = lm.getLineNumber(Math.max(0, pos.getStartPosition(u, i)));
            String aqui = "[" + cita(rel) + "," + l + "," + l0 + "]";
            Def suya = e == null ? null : defs.get(e);
            boolean seguro = e instanceof ExecutableElement && e.getEnclosingElement().asType().getKind() != TypeKind.ERROR;
            if (suya != null) suya.llamadas.add(aqui);
            for (Def d : suyas) {
              if (d == suya) continue;
              boolean duda = !seguro;
              // A través de la clase o la interfaz de la que hereda puede acabar en esta
              if (!duda) {
                try {
                  duda = tipos.isSubtype(tipos.erasure(d.e.getEnclosingElement().asType()), tipos.erasure(e.getEnclosingElement().asType()));
                } catch (Throwable x) {
                  duda = true;
                }
              }
              if (duda) d.dudosas.add(aqui);
            }
          }
          return super.visitMethodInvocation(i, v);
        }
      }.scan(u, null);
    }
    StringBuilder o = new StringBuilder("[");
    for (Def d : defs.values()) {
      if (d.llamadas.isEmpty()) continue;
      if (o.length() > 1) o.append(",\n");
      o.append("{\"archivo\":").append(cita(d.archivo)).append(",\"linea\":").append(d.linea).append(",\"nombre\":").append(cita(d.nombre)).append(",\"clase\":").append(cita(d.clase)).append(",\"repetida\":").append(porNombre.get(d.nombre).size() > 1).append(",\"llamadas\":[").append(String.join(",", d.llamadas)).append("],\"dudosas\":[").append(String.join(",", d.dudosas)).append("]}");
    }
    System.out.println(o.append("]"));
  }
}
