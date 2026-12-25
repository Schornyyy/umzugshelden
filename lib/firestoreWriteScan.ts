import path from "node:path";
import ts from "typescript";

/**
 * Findet mit dem TypeScript-Typprüfer jeden Firestore-Schreibaufruf im Projekt (Admin- und
 * Client-SDK). Grundlage für den Test, der direkte Schreibzugriffe auf Seiteninhalte verbietet.
 */

export type WriteCall = { file: string; line: number; receiver: string; method: string };

const WRITE_METHODS = new Set(["set", "update", "delete", "create", "add"]);
const RECEIVERS = new Set(["DocumentReference", "CollectionReference", "WriteBatch", "Transaction", "BulkWriter"]);
const CLIENT_FUNCTIONS = new Set(["setDoc", "updateDoc", "addDoc", "deleteDoc"]);
const SOURCE_DIRECTORIES = /^(actions|app|components|config|customHooks|hooks|lib|provider|scripts|utils)\//u;

function isFirestoreDeclaration(symbol: ts.Symbol | undefined) {
  return Boolean(symbol?.declarations?.some((declaration) => /[\\/](@google-cloud[\\/]firestore|@firebase[\\/]firestore)[\\/]/u.test(declaration.getSourceFile().fileName)));
}

function firestoreType(type: ts.Type): string | null {
  const types = type.isUnion() ? type.types : [type];
  for (const entry of types) {
    const symbol = entry.getSymbol() ?? entry.aliasSymbol;
    if (symbol && RECEIVERS.has(symbol.getName()) && isFirestoreDeclaration(symbol)) return symbol.getName();
  }
  return null;
}

export function scanFirestoreWrites(root: string): WriteCall[] {
  const config = ts.readConfigFile(path.join(root, "tsconfig.json"), ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root);
  const relative = (file: string) => path.relative(root, file).replace(/\\/gu, "/");
  const files = parsed.fileNames.filter((file) => SOURCE_DIRECTORIES.test(relative(file)) && !file.endsWith(".test.ts"));
  const program = ts.createProgram(files, { ...parsed.options, noEmit: true });
  const checker = program.getTypeChecker();
  const calls: WriteCall[] = [];
  for (const source of program.getSourceFiles()) {
    const file = relative(source.fileName);
    if (!SOURCE_DIRECTORIES.test(file) || file.endsWith(".test.ts")) continue;
    const add = (node: ts.Node, receiver: string, method: string) =>
      calls.push({ file, line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, receiver: receiver.replace(/\s+/gu, ""), method });
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node)) {
        const callee = node.expression;
        if (ts.isPropertyAccessExpression(callee) && WRITE_METHODS.has(callee.name.text)) {
          if (firestoreType(checker.getTypeAtLocation(callee.expression))) add(node, callee.expression.getText(source), callee.name.text);
        } else if (ts.isIdentifier(callee) && CLIENT_FUNCTIONS.has(callee.text)) {
          add(node, node.arguments[0]?.getText(source) ?? "", callee.text);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return calls;
}
