import React, { useEffect, useRef } from 'react';
import { generate, correction } from 'lean-qr';

function hexToRgba(hex) {
  let h = String(hex || '#000000').replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h, 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
}

/**
 * Renderiza um QR Code real (ISO-18004) em Canvas com contraste máximo para leitura imediata na recepção.
 */
export default function QrCodeBox({
  value,
  size = 168,
  showDownload = true,
  downloadName = 'qrcode-convite-rit.png',
  gymName = 'Sua Academia',
  accentColor = '#D0FF00'
}) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !value) return;
    try {
      const code = generate(String(value), { minCorrectionLevel: correction.M });
      code.toCanvas(canvas, {
        on: hexToRgba('#000000'),
        off: hexToRgba('#ffffff'),
        padX: 3,
        padY: 3
      });
    } catch (e) {
      console.warn('Erro ao gerar QR:', e);
    }
  }, [value]);

  const handleDownloadPng = () => {
    const srcCanvas = canvasRef.current;
    if (!srcCanvas || !value) return;
    try {
      const exportSize = 512;
      const outCanvas = document.createElement('canvas');
      outCanvas.width = exportSize;
      outCanvas.height = exportSize;
      const ctx = outCanvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, exportSize, exportSize);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(srcCanvas, 0, 0, exportSize, exportSize);
      const dataUrl = outCanvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = downloadName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e) {
      console.warn('Erro ao exportar PNG do QR:', e);
    }
  };

  const handleDownloadPosterPng = () => {
    const srcCanvas = canvasRef.current;
    if (!srcCanvas || !value) return;
    try {
      const W = 1240;
      const H = 1754;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const accent = /^#[0-9a-f]{6}$/i.test(String(accentColor || '')) ? accentColor : '#D0FF00';
      const title = String(gymName || 'Sua Academia').trim().slice(0, 38);

      // Fundo editorial escuro
      ctx.fillStyle = '#0B0D10';
      ctx.fillRect(0, 0, W, H);

      // Barra superior na cor da academia
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, W, 22);

      // Pílula de destaque com nome da unidade
      ctx.fillStyle = '#171B22';
      ctx.beginPath();
      ctx.roundRect(90, 95, W - 180, 92, 24);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.font = '700 40px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(title.toUpperCase(), W / 2, 141);

      // Manchete principal
      ctx.fillStyle = '#F6F7F4';
      ctx.font = '800 72px system-ui, -apple-system, sans-serif';
      ctx.fillText('Seu treino no celular', W / 2, 285);
      ctx.fillStyle = accent;
      ctx.fillText('em 3 segundos.', W / 2, 370);

      ctx.fillStyle = '#B8C0CE';
      ctx.font = '500 34px system-ui, -apple-system, sans-serif';
      ctx.fillText('Não ocupa memória e não precisa baixar na loja.', W / 2, 452);

      // Card branco do QR Code
      const cardSize = 680;
      const cardX = (W - cardSize) / 2;
      const cardY = 525;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardSize, cardSize, 42);
      ctx.fill();

      const qrPad = 56;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(srcCanvas, cardX + qrPad, cardY + qrPad, cardSize - qrPad * 2, cardSize - qrPad * 2);

      // Dois blocos instrutivos (Android e iPhone)
      const boxY = 1275;
      const boxW = 505;
      const boxH = 290;
      const drawStepBox = (x, head, l1, l2) => {
        ctx.fillStyle = '#14181E';
        ctx.strokeStyle = '#2B323E';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(x, boxY, boxW, boxH, 28);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.fillStyle = accent;
        ctx.font = '800 32px system-ui, -apple-system, sans-serif';
        ctx.fillText(head, x + 36, boxY + 62);

        ctx.fillStyle = '#E8ECF2';
        ctx.font = '600 27px system-ui, -apple-system, sans-serif';
        ctx.fillText(l1, x + 36, boxY + 138);
        ctx.fillText(l2, x + 36, boxY + 204);
      };

      drawStepBox(90, 'No Android (Chrome)', '1. Aponte a câmera ao QR Code', '2. Toque em Instalar aplicativo');
      drawStepBox(645, 'No iPhone (Safari)', '1. Abra o link pelo QR Code', '2. Compartilhar → Tela de Início');

      // Rodapé discreto
      ctx.textAlign = 'center';
      ctx.fillStyle = '#8A93A2';
      ctx.font = '600 26px system-ui, -apple-system, sans-serif';
      ctx.fillText(String(value).slice(0, 72), W / 2, 1655);

      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `cartaz-a4-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e) {
      console.warn('Erro ao gerar Cartaz A4 PNG:', e);
    }
  };

  return (
    <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
      <div className="b2b-qr-frame" style={{ width: size, height: size }}>
        <canvas
          ref={canvasRef}
          style={{ width: '100%', height: '100%', imageRendering: 'pixelated', borderRadius: 10, display: 'block' }}
        />
      </div>
      {showDownload && value && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
          <button
            type="button"
            className="btn ghost sm"
            onClick={handleDownloadPng}
            title="Baixar QR Code em PNG de alta resolução (512×512) para impressão ou WhatsApp"
            style={{ fontSize: 14, minHeight: 32, padding: '4px 10px' }}
          >
            Baixar QR (PNG)
          </button>
          <button
            type="button"
            className="btn ghost sm"
            onClick={handleDownloadPosterPng}
            title="Baixar Cartaz A4 pronto para imprimir e colar na recepção com guia Android e iPhone"
            style={{ fontSize: 14, minHeight: 32, padding: '4px 10px' }}
          >
            Baixar Cartaz A4 (PNG)
          </button>
        </div>
      )}
    </div>
  );
}
