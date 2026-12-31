/**
 * Prepara o áudio do compartilhamento de tela.
 *
 * Quando o navegador entrega faixas de áudio da tela/aba/sistema, elas são
 * reunidas em UMA única faixa de saída (passando por um AudioContext), para que
 * o receptor receba um só stream de áudio junto com o vídeo. Sem áudio da
 * tela, o stream sai apenas com o vídeo.
 *
 * O microfone NÃO passa por aqui: ele tem um canal de voz WebRTC próprio
 * (`useVoiceChat`), disponível para os dois participantes em qualquer modo.
 */
export class ScreenAudioMixer {
  readonly stream: MediaStream;
  readonly hasDisplayAudio: boolean;
  private readonly ctx: AudioContext | null = null;
  private readonly destination: MediaStreamAudioDestinationNode | null = null;
  private readonly displayNodes: AudioNode[] = [];
  private closed = false;

  constructor(displayStream: MediaStream, existingContext?: AudioContext) {
    const videoTracks = displayStream.getVideoTracks();
    const displayAudioTracks = displayStream.getAudioTracks();
    if (videoTracks.length === 0) {
      throw new Error('Nenhuma tela foi selecionada.');
    }

    this.hasDisplayAudio = displayAudioTracks.length > 0;

    if (!this.hasDisplayAudio) {
      // Nada para mixar: libera o contexto criado durante o clique e envia
      // somente o vídeo.
      if (existingContext) void existingContext.close().catch(() => undefined);
      this.stream = new MediaStream(videoTracks);
      return;
    }

    // Reaproveita o AudioContext criado durante o clique quando possível. Se o
    // contexto chegar suspenso (o seletor de tela demorou e o gesto expirou),
    // ainda tentamos retomá-lo; o áudio volta assim que o navegador permitir.
    this.ctx = existingContext ?? new AudioContext();
    this.destination = this.ctx.createMediaStreamDestination();

    for (const track of displayAudioTracks) {
      const source = this.ctx.createMediaStreamSource(new MediaStream([track]));
      const gain = this.ctx.createGain();
      gain.gain.value = 0.9;
      source.connect(gain);
      gain.connect(this.destination);
      this.displayNodes.push(source, gain);
    }

    this.stream = new MediaStream([...videoTracks, ...this.destination.stream.getAudioTracks()]);
    this.resume();
  }

  /** Tenta retomar o contexto de áudio; chamar também dentro de gestos do usuário. */
  resume(): void {
    if (this.closed || !this.ctx) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    try {
      this.displayNodes.forEach((node) => node.disconnect());
      this.destination?.stream.getAudioTracks().forEach((track) => track.stop());
    } catch {
      // nós já desconectados
    }
    if (this.ctx) void this.ctx.close().catch(() => undefined);
  }
}
