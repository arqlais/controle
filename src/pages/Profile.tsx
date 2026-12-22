import { PixKeyInput } from '../components/PixKeyInput'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useStore } from '../store'
import { CLOUD, supabase } from '../cloud'
import { signOut } from '../components/Auth'
import { GoogleButton } from '../components/Signup'
import { Icon } from '../components/Icon'
import { InstallHint } from '../components/InstallHint'
import { AVATAR_ICONS, AvatarGlyph } from '../components/Avatar'
import { EmailInput, Field, PhoneInput, Section, CepInput } from '../components/ui'
import { toast } from '../components/dialog'
import { PhotoCrop } from '../components/PhotoCrop'
import type { Settings } from '../types'
import { rdlMode } from '../rdl'
import { DEFAULT_PAGE, pageLink, pagePayload, publishPage, unpublishPage, type StudioPageCfg } from '../studioPage'
import { atHandle, cleanSite, docKind, fitImage, formatDoc, showDoc, typeHandle } from '../utils'

/* Perfil do estúdio: quem você é, como aparece nas propostas e recibos, e a sua conta. */

const CHECK: [keyof Settings, string][] = [
  ['brandName', 'nome da marca'],
  ['legalName', 'nome completo'],
  ['ownerName', 'como te chamo'],
  ['phone', 'whatsapp'],
  ['email', 'e-mail'],
  ['pixKey', 'chave pix'],
  ['instagram', 'instagram'],
  ['logo', 'foto, logo ou símbolo'],
]

// foto ou símbolo escolhido contam como preenchido
export const profileMissing = (s: Settings) => CHECK.filter(([k]) => !(k === 'logo' && s.avatarIcon) && !String(s[k] ?? '').trim()).map(([, l]) => l)

/** Só o essencial (bolinha no menu): nome, como te chamo, um contato e o pix. */
export const profileImportant = (s: Settings) =>
  [
    !s.brandName.trim() && 'nome da marca',
    !(s.ownerName.trim() || s.legalName.trim()) && 'seu nome',
    !(s.phone.trim() || s.email.trim()) && 'whatsapp ou e-mail',
    !s.pixKey.trim() && 'chave pix',
  ].filter(Boolean) as string[]

export function initials(s: Settings) {
  const base = (s.ownerName || s.legalName || s.brandName || '?').trim()
  const parts = base.split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}

export default function Profile() {
  const { data, setSettings, userEmail } = useStore()
  const s = data.settings
  const set = (patch: Partial<Settings>) => setSettings(patch)
  const [cepState, setCepState] = useState('')
  const logoRef = useRef<HTMLInputElement>(null)
  const missing = profileMissing(s)
  const done = CHECK.length - missing.length
  const pct = Math.round((done / CHECK.length) * 100)

  const [cropFile, setCropFile] = useState<File | null>(null)
  const onLogo = (f?: File) => {
    if (!f) return
    if (f.type === 'image/svg+xml') {
      void fitImage(f)
        .then((logo) => set({ logo }))
        .catch(() => toast('Não consegui abrir essa imagem. Tente JPG ou PNG.'))
      return
    }
    setCropFile(f)
  }

  const contacts = [s.phone, atHandle(s.instagram), cleanSite(s.website), s.email].filter((x) => x.trim())

  return (
    <div className="page profile">
      <div className="page-head">
        <div>
          <p className="eyebrow">sua conta</p>
          <h1>
            perfil <em>do estúdio</em>
          </h1>
        </div>
      </div>

      <section className="card profile-hero">
        <div className="profile-avatar-col">
          <div className="profile-avatar-wrap">
            <div className="profile-avatar" onClick={() => logoRef.current?.click()}>
              <AvatarGlyph s={s} size={38} />
            </div>
            <button type="button" className="profile-avatar-badge" onClick={() => logoRef.current?.click()} aria-label={s.logo ? 'Trocar foto' : 'Enviar foto'} title={s.logo ? 'Trocar foto' : 'Enviar foto'}>
              <Icon name={s.logo ? 'edit' : 'plus'} size={15} />
            </button>
          </div>
          <input ref={logoRef} type="file" accept="image/*" hidden onChange={(e) => (onLogo(e.target.files?.[0]), (e.target.value = ''))} />
          {cropFile && <PhotoCrop file={cropFile} onCancel={() => setCropFile(null)} onDone={(logo) => (set({ logo }), setCropFile(null))} />}
          {s.logo && (
            <button className="link profile-remove" onClick={() => set({ logo: '' })}>
              remover foto
            </button>
          )}
        </div>
        <div className="grow">
          <h2 className="profile-name">
            {s.brandName.replace(/\.$/, '') || 'seu estúdio'}
            <i>.</i>
          </h2>
          {s.tagline && <p className="profile-tag">{s.tagline}</p>}
          <ul className="profile-meta">
            <li>
              <Icon name="user" size={14} /> {s.legalName || 'nome completo não preenchido'}
            </li>
            {s.city && (
              <li>
                <Icon name="home" size={14} /> {s.city}
              </li>
            )}
            {userEmail && (
              <li title="E-mail de login">
                <Icon name="mail" size={14} /> {userEmail}
              </li>
            )}
          </ul>
        </div>
        <div className="profile-progress">
          <div className="profile-ring" style={{ ['--pct' as string]: `${pct}%` }}>
            <span>{pct}%</span>
          </div>
          <span className="small muted">{missing.length ? `falta: ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? '…' : ''}` : 'perfil completo'}</span>
        </div>
      </section>

      <div className="grid-2 is-even">
        <Section title="o estúdio">
          <div className="form-grid two">
            <Field label="Nome da marca" hint="Aparece no menu e na proposta.">
              <input value={s.brandName} onChange={(e) => set({ brandName: e.target.value })} placeholder="Ex.: laís" />
            </Field>
            <Field label="Especialidade / slogan">
              <textarea className="auto-grow" rows={1} value={s.tagline} onChange={(e) => set({ tagline: e.target.value.replace(/\n/g, ' ') })} placeholder="Ex.: renderização · modelagem · detalhamento" />
            </Field>
            <Field label="Nome completo" hint="Vai no topo da proposta e no recibo.">
              <input value={s.legalName} onChange={(e) => set({ legalName: e.target.value })} />
            </Field>
            <Field label="Como te chamo" hint="Usado no “bom dia” e nas mensagens.">
              <input value={s.ownerName} onChange={(e) => set({ ownerName: e.target.value })} />
            </Field>
            <Field label="CPF / CNPJ" hint={docKind(s.document) ? `${docKind(s.document)} · só aparece no recibo.` : 'Só aparece no recibo.'}>
              <input value={showDoc(s.document)} onChange={(e) => set({ document: formatDoc(e.target.value) })} inputMode="numeric" placeholder="só os números" />
            </Field>
            <Field label="Cidade">
              <input value={s.city} onChange={(e) => set({ city: e.target.value })} />
            </Field>
            <Field label="CEP" hint={cepState || 'Com o CEP, a rua e a cidade vêm sozinhas.'}>
              <CepInput id="profile-cep" value={s.cep ?? ''} onChange={(cep) => set({ cep })} onState={setCepState} onFound={({ address, city }) => set({ address, city })} />
            </Field>
            <Field label="Número e complemento">
              <input value={s.addressNumber ?? ''} onChange={(e) => set({ addressNumber: e.target.value })} placeholder="Ex.: 120, apto 32" />
            </Field>
            <Field label="Endereço" span={2} hint="Rua e bairro.">
              <input value={s.address ?? ''} onChange={(e) => set({ address: e.target.value })} placeholder="Rua, bairro" />
            </Field>
            <Field group label="Sem foto? escolha um símbolo" span={2} hint={s.logo ? 'Aparece quando você remover a foto.' : 'Aparece redondo no canto do menu e no perfil.'}>
              <div className="avatar-picker">
                {AVATAR_ICONS.map(([name, label]) => (
                  <button
                    key={name}
                    type="button"
                    className={`avatar-pick ${(s.avatarIcon || 'user') === name ? 'on' : ''}`}
                    onClick={() => set({ avatarIcon: name })}
                    title={label}
                    aria-label={label}
                    aria-pressed={(s.avatarIcon || 'user') === name}
                  >
                    <Icon name={name} size={20} />
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Foto ou logo" span={2} hint="Aparece redonda no canto do menu. JPG ou PNG, de qualquer tamanho (a gente ajusta).">
              <div className="row gap-s">
                {s.logo ? <img src={s.logo} alt="" className="photo-preview" /> : <span className="muted small">Sem foto.</span>}
                <button className="btn small" onClick={() => logoRef.current?.click()}>
                  <Icon name="upload" size={14} /> {s.logo ? 'Trocar' : 'Enviar'}
                </button>
                {s.logo && (
                  <button className="btn small ghost" onClick={() => set({ logo: '' })}>
                    <Icon name="trash" size={14} /> Remover foto
                  </button>
                )}
              </div>
            </Field>
          </div>
        </Section>

        <div className="stack">
          <Section title="contato e recebimento">
            <p className="muted small" style={{ marginTop: 0 }}>
              WhatsApp, e-mail, Instagram e site vão <b>automaticamente para o rodapé da proposta</b>. Deixe em branco o que não quiser mostrar.
            </p>
            <div className="form-grid two">
              <Field label="WhatsApp">
                <PhoneInput id="profile-phone" value={s.phone} onChange={(v) => set({ phone: v })} placeholder="+55 11 99999-9999" />
              </Field>
              <Field label="E-mail de contato">
                <EmailInput id="profile-email" value={s.email} onChange={(v) => set({ email: v })} />
              </Field>
              <Field label="Instagram">
                <input value={s.instagram} onChange={(e) => set({ instagram: typeHandle(e.target.value) })} placeholder="@seuperfil" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
              </Field>
              <Field label="Site">
                <input value={s.website} onChange={(e) => set({ website: e.target.value })} placeholder="seusite.com.br" />
              </Field>
              <Field group label="Chave pix" span={2} hint="Escolha o tipo e digite: a pontuação entra sozinha. Não vai no PDF; entra nas mensagens de cobrança.">
                <PixKeyInput value={s.pixKey} type={s.pixType} onChange={(v) => set(v)} />
              </Field>
            </div>
          </Section>

          <Section title="assim aparece na proposta">
            <div className={`profile-preview ${rdlMode() ? 'is-rdl' : ''}`}>
              <div className="pp-bar">
                <span>{(s.legalName || s.ownerName || s.brandName || 'seu nome').toUpperCase()}</span>
                <span>{new Date().getFullYear()}</span>
              </div>
              <div className="pp-body">
                <span className="pp-title">orçamento</span>
                <div className="pp-lines">
                  <i />
                  <i />
                  <i />
                </div>
              </div>
              <div className="pp-foot">{contacts.length ? contacts.join('   ·   ') : 'preencha seus contatos para aparecerem aqui'}</div>
            </div>
          </Section>
        </div>
      </div>

      <StudioPageSection />
      <AccountSection email={userEmail} />
    </div>
  )
}

/** Vincular o Google a uma conta criada com e-mail e senha: depois dá para entrar pelos dois jeitos. */
function GoogleLink() {
  const [linked, setLinked] = useState<string | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    void supabase!.auth.getUserIdentities().then(({ data }) => {
      const g = data?.identities.find((i) => i.provider === 'google')
      setLinked(g ? String(g.identity_data?.email ?? 'conta Google') : null)
    }, () => setLinked(null))
  }, [])
  if (linked === undefined) return null
  if (linked)
    return (
      <p className="google-linked">
        <Icon name="check" size={14} /> Google vinculado · {linked}
      </p>
    )
  return (
    <GoogleButton
      busy={busy}
      label="vincular minha conta Google"
      onClick={async () => {
        setBusy(true)
        const { error } = await supabase!.auth.linkIdentity({ provider: 'google', options: { redirectTo: window.location.origin + window.location.pathname + '#/perfil' } })
        setBusy(false)
        if (error) toast(/manual linking/i.test(error.message) ? 'O vínculo ainda não está liberado no Supabase (Authentication → Sign In / Providers → "Allow manual linking").' : 'Não foi possível vincular agora. Tente de novo.')
      }}
    />
  )
}

function AccountSection({ email }: { email: string }) {
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const change = async (e: FormEvent) => {
    e.preventDefault()
    if (pw.length < 8) return toast('Use pelo menos 8 caracteres.')
    if (pw !== pw2) return toast('As duas senhas não são iguais.')
    setBusy(true)
    const { error } = await supabase!.auth.updateUser({ password: pw })
    setBusy(false)
    if (error) return toast('Não foi possível trocar a senha agora. Tente de novo.')
    setPw('')
    setPw2('')
    toast('Senha alterada.')
  }
  return (
    <>
    {!rdlMode() && (
      <Section title="no celular">
        <InstallHint always />
      </Section>
    )}
    <Section title="conta e segurança">
      {CLOUD ? (
        <div className="account-grid">
          <div>
            <span className="field-label">e-mail de login</span>
            <p className="account-email">{email}</p>
            <GoogleLink />
            <button className="btn ghost small" onClick={() => signOut()}>
              <Icon name="x" size={14} /> sair desta conta
            </button>
          </div>
          <form className="stack" onSubmit={change}>
            <span className="field-label">trocar senha</span>
            {/* o navegador precisa do usuário junto da senha; senão preenche a busca com o e-mail */}
            <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
            <input type="password" autoComplete="new-password" placeholder="nova senha (mín. 8 caracteres)" value={pw} onChange={(e) => setPw(e.target.value)} />
            <input type="password" autoComplete="new-password" placeholder="repita a nova senha" value={pw2} onChange={(e) => setPw2(e.target.value)} />
            <button className="btn small" disabled={busy || !pw}>
              {busy ? 'salvando…' : 'salvar nova senha'}
            </button>
          </form>
        </div>
      ) : (
        <p className="muted small">Nesta versão os dados ficam só neste navegador. Use o site com login para sincronizar entre aparelhos.</p>
      )}
    </Section>
    </>
  )
}

/** Página do profissional (link da bio): liga, escreve a apresentação, escolhe os serviços e publica. */
function StudioPageSection() {
  const { data, setSettings, userId } = useStore()
  const s = data.settings
  const cfg = { ...DEFAULT_PAGE, ...(s.page ?? {}) }
  const set = (patch: Partial<StudioPageCfg>) => setSettings({ page: { ...cfg, ...patch } })
  const [busy, setBusy] = useState(false)
  const link = pageLink(userId)
  const services = s.services.filter((x) => x.id !== 'personalizado' && x.name.trim())
  const shown = (id: string) => !cfg.services.length || cfg.services.includes(id)
  const toggleService = (id: string) => {
    const cur = cfg.services.length ? cfg.services : services.map((x) => x.id)
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]
    set({ services: next.length === services.length ? [] : next })
  }
  const publish = async (on = true) => {
    setBusy(true)
    try {
      if (on) await publishPage(userId, pagePayload(s, { ...cfg, on: true }))
      else await unpublishPage(userId)
      set({ on })
      toast(on ? 'Página no ar. Coloque o link na bio do Instagram.' : 'Página tirada do ar.')
    } catch {
      toast('Não foi possível agora. Confira a internet e tente de novo.')
    }
    setBusy(false)
  }
  return (
    <Section
      title="sua página (link da bio)"
      hint="Uma página com o que você faz e um botão de pedir orçamento. O pedido chega como aviso, com o cliente e o rascunho do orçamento prontos."
      action={
        cfg.on ? (
          <button className="btn small ghost" disabled={busy} onClick={() => void publish(false)}>
            <Icon name="eye-off" size={14} /> tirar do ar
          </button>
        ) : undefined
      }
    >
      <div className="form-grid">
        <Field label="Frase de abertura" hint="O que você faz, em uma linha.">
          <input value={cfg.headline} onChange={(e) => set({ headline: e.target.value })} placeholder="imagens 3D e executivo para escritórios de arquitetura" />
        </Field>
        <Field label="Sobre você" span={2}>
          <textarea rows={3} value={cfg.bio} onChange={(e) => set({ bio: e.target.value })} placeholder="como você trabalha, prazos, para quem…" spellCheck lang="pt-BR" />
        </Field>
      </div>
      <span className="field-label">serviços que aparecem</span>
      <div className="row gap-s wrap">
        {services.map((x) => (
          <button key={x.id} type="button" className={`chip ${shown(x.id) ? 'active' : ''}`} onClick={() => toggleService(x.id)} aria-pressed={shown(x.id)}>
            {shown(x.id) && <Icon name="check" size={12} />} {x.name}
          </button>
        ))}
      </div>
      <div className="row gap wrap">
      <label className="check">
        <input type="checkbox" checked={cfg.showPrices} onChange={(e) => set({ showPrices: e.target.checked })} /> mostrar “a partir de R$”
      </label>
      <label className="check">
        <input type="checkbox" checked={cfg.photos} onChange={(e) => set({ photos: e.target.checked })} /> mostrar as fotos do portfólio
      </label>
      </div>
      {cfg.on && (
        <div className="sg-link">
          <input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Link da sua página" />
          <button className="btn ghost small" onClick={() => navigator.clipboard?.writeText(link).then(() => toast('Link copiado.'))}>
            <Icon name="copy" size={14} />
          </button>
          <a className="btn ghost small" href={link} target="_blank" rel="noreferrer">
            ver
          </a>
        </div>
      )}
      <div className="row gap-s">
        <button className="btn primary small" disabled={busy} onClick={() => void publish(true)}>
          {cfg.on ? 'atualizar a página' : 'colocar a página no ar'}
        </button>
      </div>
    </Section>
  )
}
