import { useState } from "react";
import { useStore } from "../store";
import { go } from "../router";
import type { Client, Quote } from "../types";
import {
  defaultClientType,
  fmtDate,
  money,
  nextQuoteNumber,
  quoteNumber,
  today,
  uid,
} from "../utils";
import { readQuote, textOfFile, type ReadQuote } from "../quoteFromFile";
import { newClient } from "./forms";
import { ClientPicker } from "./ClientPicker";
import { DateInput } from "./DateInput";
import { CloseDeal } from "./quick";
import { Field, Modal, MoneyInput, Segmented } from "./ui";
import { Icon } from "./Icon";
import { toast } from "./dialog";

/* Anexar orçamento feito fora do sistema (PDF, print ou texto): lê o nº, o cliente, os serviços e o valor,
   a dona confere e salva. "Já fechou" abre o fechamento: vira demanda com os pagamentos. Só a dona. */

type Line = { id: string; title: string; price: number };
type Status = "enviado" | "fechou";

export function AttachQuote({ onClose }: { onClose: () => void }) {
  const { data, upsert } = useStore();
  const [step, setStep] = useState<"arquivo" | "conferir">("arquivo");
  const [busy, setBusy] = useState(false);
  const [paste, setPaste] = useState("");
  const [fileName, setFileName] = useState("");
  const [found, setFound] = useState<ReadQuote | null>(null);
  const [number, setNumber] = useState("");
  const [date, setDate] = useState(today());
  const [clientId, setClientId] = useState("");
  const [newName, setNewName] = useState("");
  const [title, setTitle] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState<Status>("enviado");
  const [closing, setClosing] = useState<Quote | null>(null);

  const sum =
    Math.round(lines.reduce((n, l) => n + (l.price || 0), 0) * 100) / 100;
  const num = Number(number);
  const taken =
    num > 0
      ? data.quotes.find((q) => !q.noNumber && q.number === num)
      : undefined;

  const fill = (text: string, name: string) => {
    if (!text.trim()) {
      toast(
        "Não consegui ler texto nesse arquivo. Cole o texto do orçamento ou preencha à mão.",
      );
      return;
    }
    const r = readQuote(text, data.clients);
    setFound(r);
    setFileName(name);
    setNumber(String(r.number ?? nextQuoteNumber(data)));
    setDate(r.date || today());
    setClientId(r.clientId);
    setNewName(r.clientId ? "" : r.clientName);
    setTitle(r.title || r.items[0]?.title || "");
    setLines(
      r.items.length
        ? r.items.map((x) => ({ id: uid(), ...x }))
        : [{ id: uid(), title: "", price: r.total }],
    );
    setTotal(r.total);
    setStep("conferir");
  };
  const pick = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    try {
      fill(await textOfFile(f), f.name);
    } catch {
      toast(
        "Não consegui abrir esse arquivo. Tente o PDF de novo ou cole o texto.",
      );
    } finally {
      setBusy(false);
    }
  };
  const manual = () => {
    setFound(null);
    setNumber(String(nextQuoteNumber(data)));
    setLines([{ id: uid(), title: "", price: 0 }]);
    setStep("conferir");
  };

  const setLine = (id: string, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const value = total > 0 ? total : sum;

  const save = () => {
    if (!(num > 0)) return toast("Coloque o nº da proposta.");
    if (!clientId && !newName.trim()) return toast("Escolha o cliente.");
    if (!(value > 0)) return toast("Coloque o valor do orçamento.");
    let cid = clientId;
    if (!cid) {
      const c: Client = {
        ...newClient(defaultClientType(data.settings.workProfile)),
        name: newName.trim(),
        createdAt: date,
      };
      upsert("clients", c);
      cid = c.id;
    }
    const items = lines.filter((l) => l.title.trim() || l.price > 0);
    // desconto: diferença entre a soma dos serviços e o total escrito no orçamento
    const discount =
      total > 0 && sum > total ? Math.round((sum - total) * 100) / 100 : 0;
    const q: Quote = {
      id: uid(),
      number: num,
      imported: true, // número real: não entra na reorganização dos rascunhos
      clientId: cid,
      title: title.trim(),
      mode: "escopo",
      pdf: true,
      area: 0,
      clientLabel: "",
      items: (items.length
        ? items
        : [{ id: uid(), title: title.trim() || "serviço", price: value }]
      ).map((l) => ({
        id: uid(),
        service: "",
        title: l.title.trim() || "serviço",
        detail: "",
        description: "",
        quantity: 1,
        complexity: "media",
        price: items.length ? l.price : value,
        auto: false,
      })),
      options: [],
      chosenOption: "",
      discount,
      discountNote: "",
      files: "",
      filesAuto: true,
      schedule: "",
      urgency: false,
      deadlineDays: 10,
      validityDays: 15,
      revisions: 1,
      paymentTerms: "",
      notes: fileName ? `Anexado de ${fileName}.` : "Lançado à mão.",
      status: "enviado",
      sentAt: date,
      dateFixed: true,
      createdAt: date,
      projectId: "",
    };
    upsert("quotes", q);
    if (status === "fechou") {
      setClosing(q); // fechamento: cria a demanda e lança os pagamentos
      return;
    }
    toast(`Orçamento ${quoteNumber(q)} salvo como enviado.`);
    onClose();
    go("orcamentos", q.id);
  };

  if (closing)
    return (
      <CloseDeal
        q={closing}
        onClose={onClose}
        onDone={(id) => (onClose(), go("projetos", id))}
      />
    );

  if (step === "arquivo")
    return (
      <Modal title="anexar orçamento" onClose={onClose}>
        <div className="imp">
          <p className="muted small">
            Orçamento feito fora do sistema (por exemplo, com o Claude): o
            sistema lê o nº, o cliente, os serviços e o valor. Você confere
            antes de salvar.
          </p>
          <label className={`imp-drop ${busy ? "is-busy" : ""}`}>
            <Icon name="download" size={22} />
            <b>{busy ? "lendo…" : "escolher o PDF ou o print"}</b>
            <small>PDF, foto ou print da proposta</small>
            <input
              type="file"
              accept="application/pdf,.pdf,image/*"
              onChange={(e) => void pick(e.target.files?.[0])}
            />
          </label>
          <details className="imp-paste">
            <summary>ou cole o texto do orçamento</summary>
            <textarea
              rows={6}
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
              placeholder="Cole aqui o texto da proposta (com os valores)."
            />
            <button
              className="btn primary"
              disabled={!paste.trim()}
              onClick={() => fill(paste, "")}
            >
              ler o texto
            </button>
          </details>
          <button className="link small" onClick={manual}>
            preencher à mão
          </button>
        </div>
      </Modal>
    );

  return (
    <Modal
      wide
      title="conferir o orçamento"
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={() => setStep("arquivo")}>
            voltar
          </button>
          <button className="btn primary" onClick={save}>
            <Icon name="check" size={15} />{" "}
            {status === "fechou" ? "salvar e fechar" : "salvar"}
          </button>
        </>
      }
    >
      <div className="imp">
        {fileName && (
          <p className="muted small">
            Lido de <b>{fileName}</b>. Confira cada campo: o que não estava
            claro no arquivo ficou em branco.
          </p>
        )}
        <div className="form-grid">
          <Field
            label="Nº da proposta"
            hint={
              found && found.number === null
                ? "Não achei o nº no arquivo: sugeri o próximo. Troque se for outro."
                : taken
                  ? `Esse nº já é da proposta de ${data.clients.find((c) => c.id === taken.clientId)?.name ?? "outro cliente"} (${fmtDate(taken.createdAt)}).`
                  : undefined
            }
          >
            <input
              inputMode="numeric"
              value={number}
              onChange={(e) => setNumber(e.target.value.replace(/\D/g, ""))}
              placeholder="Ex.: 175"
            />
          </Field>
          <Field label="Data">
            <DateInput value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Cliente" span={2}>
            {!clientId && newName ? (
              <div className="att-new-client">
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  aria-label="Nome do cliente novo"
                />
                <small className="muted">
                  Cliente novo, criado ao salvar.{" "}
                  <button
                    type="button"
                    className="link small"
                    onClick={() => setNewName("")}
                  >
                    escolher um já cadastrado
                  </button>
                </small>
              </div>
            ) : (
              <ClientPicker
                clients={data.clients.filter((c) => !c.archived)}
                value={clientId}
                onChange={(id) => {
                  setClientId(id);
                  setNewName("");
                }}
                onCreate={(name) => {
                  setClientId("");
                  setNewName(name);
                }}
              />
            )}
          </Field>
          <Field label="Título" span={2}>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: Renders apartamento Savassi"
            />
          </Field>
        </div>

        <div className="att-lines">
          <span className="field-label">serviços e valores</span>
          {lines.map((l) => (
            <div key={l.id} className="att-line">
              <input
                value={l.title}
                onChange={(e) => setLine(l.id, { title: e.target.value })}
                placeholder="serviço"
                aria-label="Serviço"
              />
              <MoneyInput
                value={l.price}
                onChange={(n) => setLine(l.id, { price: n })}
              />
              <button
                type="button"
                className="icon-btn subtle"
                onClick={() =>
                  setLines((ls) => ls.filter((x) => x.id !== l.id))
                }
                aria-label="Tirar serviço"
              >
                <Icon name="x" size={14} />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="btn small ghost"
            onClick={() =>
              setLines((ls) => [...ls, { id: uid(), title: "", price: 0 }])
            }
          >
            <Icon name="plus" size={13} /> serviço
          </button>
        </div>

        <div className="form-grid">
          <Field
            label="Valor total do orçamento"
            hint={
              total > 0 && sum > 0 && Math.abs(total - sum) >= 0.01
                ? `Soma dos serviços: ${money(sum)}. A diferença entra como desconto.`
                : "Em branco: usa a soma dos serviços."
            }
          >
            <MoneyInput value={total} onChange={setTotal} />
          </Field>
          <Field group label="Situação" span={2}>
            <Segmented<Status>
              value={status}
              onChange={setStatus}
              options={[
                { value: "enviado", label: "enviado, esperando resposta" },
                { value: "fechou", label: "já fechou: criar a demanda" },
              ]}
            />
          </Field>
        </div>
        <p className="att-total">
          total: <b>{money(value)}</b>
          {status === "fechou" && (
            <span className="muted small">
              {" "}
              · em seguida você escolhe o prazo e como vai receber
            </span>
          )}
        </p>
      </div>
    </Modal>
  );
}
