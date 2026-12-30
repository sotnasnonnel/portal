export type Colega = { id: string; nome: string; funcao: string | null; ativo: boolean }

export type Situacao = 'disponivel' | 'ocupado' | 'reuniao' | 'almoco' | 'ausente'
export type Presenca = { id: string; online: boolean; situacao: Situacao; frase: string | null; cor: string | null }

export type Conversa = {
  id: string
  tipo: 'direta' | 'grupo'
  titulo: string
  /** A outra pessoa, na conversa direta. */
  colega: string | null
  membros: number
  ultimo_texto: string | null
  ultimo_autor: string | null
  ultima_mensagem_em: string
  nao_lidas: number
}

export type Mensagem = {
  id: number
  conversa_id: string
  autor_id: string | null
  tipo: 'texto' | 'atencao'
  texto: string
  criada_em: string
  apagada: boolean
  anexo: { caminho: string; nome: string; tipo: string; tamanho: number } | null
  resposta: { id: number; autor_id: string | null; resumo: string } | null
  resumo: string
}
