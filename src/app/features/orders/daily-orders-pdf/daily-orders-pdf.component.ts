import { CommonModule } from '@angular/common';
import { Component, input } from '@angular/core';
import pdfMake from 'pdfmake/build/pdfmake';
import pdfFonts from 'pdfmake/build/vfs_fonts';
import { MetodoPago, Pedido } from '../../../core/interfaces/pedido.model';

pdfMake.vfs = pdfFonts && pdfFonts.pdfMake ? pdfFonts.pdfMake.vfs : pdfMake.vfs;

interface PaymentStyle {
  label: string;
  color: string;
  bg: string;
  gradient: [string, string];
}

@Component({
  selector: 'app-daily-orders-pdf',
  imports: [CommonModule],
  templateUrl: './daily-orders-pdf.component.html'
})
export class DailyOrdersPdfComponent {
  orders = input<Pedido[]>([]);
  selectedDate = input<Date>(new Date());

  private readonly paymentStyles: Record<MetodoPago, PaymentStyle> = {
    efectivo: {
      label: 'EFECTIVO',
      color: '#047857',
      bg: '#ecfdf5',
      gradient: ['#10b981', '#047857']
    },
    transferencia: {
      label: 'TRANSFERENCIA',
      color: '#6d28d9',
      bg: '#f5f3ff',
      gradient: ['#8b5cf6', '#6d28d9']
    },
    debito: {
      label: 'DÉBITO',
      color: '#1d4ed8',
      bg: '#eff6ff',
      gradient: ['#3b82f6', '#1d4ed8']
    },
    credito: {
      label: 'CRÉDITO',
      color: '#b45309',
      bg: '#fffbeb',
      gradient: ['#f59e0b', '#d97706']
    },
    mixto: {
      label: 'DIVIDIDO (MIXTO)',
      color: '#0f766e',
      bg: '#f0fdfa',
      gradient: ['#10b981', '#8b5cf6']
    },
    'por cobrar': {
      label: 'POR COBRAR',
      color: '#be123c',
      bg: '#fff1f2',
      gradient: ['#f43f5e', '#be123c']
    }
  };

  generatePdf(): void {
    const list = this.orders();
    if (!list.length) return;

    const dateStr = this.selectedDate().toLocaleDateString('es-AR', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric'
    });

    let totalEfectivo = 0;
    let totalTransferencia = 0;
    let totalDebito = 0;
    let totalCredito = 0;
    let totalPorCobrar = 0;
    let countMixto = 0;
    let totalDia = 0;

    list.forEach((order) => {
      if (order.estado === 'cancelado') return;
      const total = order.total || 0;
      totalDia += total;

      switch (order.metodoPago) {
        case 'efectivo':
          totalEfectivo += total;
          break;
        case 'transferencia':
          totalTransferencia += total;
          break;
        case 'debito':
          totalDebito += total;
          break;
        case 'credito':
          totalCredito += total;
          break;
        case 'mixto':
          countMixto++;
          totalEfectivo += order.pagoEfectivo ?? 0;
          totalTransferencia += order.pagoTransferencia ?? 0;
          break;
        case 'por cobrar':
          totalPorCobrar += total;
          break;
      }
    });

    const orderRows = list.map((order) => this.buildOrderRow(order));

    const summaryCards: any[] = [
      this.buildSummaryCard('Efectivo', totalEfectivo, this.paymentStyles.efectivo),
      this.buildSummaryCard('Transferencia', totalTransferencia, this.paymentStyles.transferencia),
      this.buildSummaryCard('Débito', totalDebito, this.paymentStyles.debito),
      this.buildSummaryCard('Crédito', totalCredito, this.paymentStyles.credito)
    ];

    if (totalPorCobrar > 0) {
      summaryCards.push(this.buildSummaryCard('Por Cobrar', totalPorCobrar, this.paymentStyles['por cobrar']));
    }

    const docDefinition: any = {
      pageSize: 'A4',
      pageMargins: [28, 32, 28, 32],
      content: [
        // Top Header with Gradient Bar
        {
          canvas: [
            {
              type: 'rect',
              x: 0,
              y: 0,
              w: 539,
              h: 5,
              r: 2,
              linearGradient: ['#4E3629', '#D4A373']
            }
          ],
          margin: [0, 0, 0, 10]
        },
        {
          columns: [
            {
              stack: [
                { text: 'PASKANA', fontSize: 20, bold: true, color: '#4E3629' },
                { text: 'Reporte Diario de Pedidos', fontSize: 11, color: '#8C6239', margin: [0, 2, 0, 0] }
              ]
            },
            {
              stack: [
                { text: dateStr.toUpperCase(), fontSize: 9, bold: true, alignment: 'right', color: '#4E3629' },
                { text: `Total de pedidos: ${list.length}`, fontSize: 9, alignment: 'right', color: '#6b7280', margin: [0, 3, 0, 0] }
              ]
            }
          ],
          margin: [0, 0, 0, 14]
        },

        // Summary Section
        { text: 'RESUMEN POR MÉTODO DE PAGO', fontSize: 9, bold: true, color: '#6b7280', margin: [0, 0, 0, 6] },
        {
          columns: summaryCards.slice(0, 4),
          columnGap: 8,
          margin: [0, 0, 0, totalPorCobrar > 0 ? 8 : 10]
        },
        ...(totalPorCobrar > 0
          ? [
            {
              columns: [
                summaryCards[4],
                { width: '*', text: '' },
                { width: '*', text: '' },
                { width: '*', text: '' }
              ],
              columnGap: 8,
              margin: [0, 0, 0, 10]
            }
          ]
          : []),

        // Total del Día Banner
        {
          table: {
            widths: ['*', 'auto'],
            body: [
              [
                {
                  stack: [
                    { text: 'TOTAL DEL DÍA', fontSize: 11, bold: true, color: '#FDFBF7' },
                    ...(countMixto > 0
                      ? [{ text: `Incluye ${countMixto} pedido(s) con pago dividido (Efectivo + Transferencia)`, fontSize: 8, color: '#FDE68A', margin: [0, 2, 0, 0] }]
                      : [])
                  ]
                },
                {
                  text: this.formatPrice(totalDia),
                  fontSize: 16,
                  bold: true,
                  color: '#FDFBF7',
                  alignment: 'right',
                  margin: [0, 1, 0, 0]
                }
              ]
            ]
          },
          layout: {
            fillColor: () => '#4E3629',
            hLineWidth: () => 0,
            vLineWidth: () => 0,
            paddingTop: () => 10,
            paddingBottom: () => 10,
            paddingLeft: () => 12,
            paddingRight: () => 12
          },
          margin: [0, 0, 0, 16]
        },

        // Orders Detail Section (Continuous List)
        { text: 'DETALLE DE PEDIDOS DEL DÍA', fontSize: 9, bold: true, color: '#6b7280', margin: [0, 0, 0, 6] },
        {
          table: {
            headerRows: 1,
            widths: [78, '*', 115, 65],
            body: [
              [
                { text: 'Pedido', style: 'tableHeader' },
                { text: 'Detalle', style: 'tableHeader' },
                { text: 'Pago', style: 'tableHeader' },
                { text: 'Total', style: 'tableHeader', alignment: 'right' }
              ],
              ...orderRows
            ]
          },
          layout: {
            fillColor: (rowIndex: number) => (rowIndex === 0 ? '#4E3629' : rowIndex % 2 === 0 ? '#FAF7F2' : '#FFFFFF'),
            hLineColor: () => '#E5E0D8',
            vLineWidth: () => 0,
            paddingTop: () => 6,
            paddingBottom: () => 6,
            paddingLeft: () => 6,
            paddingRight: () => 6
          }
        }
      ],
      styles: {
        tableHeader: {
          bold: true,
          fontSize: 8.5,
          color: '#FDFBF7'
        }
      }
    };

    const d = this.selectedDate();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const fileName = `${yyyy}-${mm}-${dd}.pdf`;

    pdfMake.createPdf(docDefinition).download(fileName);
  }

  private buildSummaryCard(title: string, amount: number, style: PaymentStyle): any {
    return {
      width: '*',
      stack: [
        {
          canvas: [
            {
              type: 'rect',
              x: 0,
              y: 0,
              w: 128,
              h: 4,
              r: 2,
              linearGradient: style.gradient
            }
          ]
        },
        {
          table: {
            widths: ['*'],
            body: [
              [
                {
                  stack: [
                    { text: title.toUpperCase(), fontSize: 7.5, bold: true, color: style.color },
                    { text: this.formatPrice(amount), fontSize: 12, bold: true, color: '#1f2937', margin: [0, 3, 0, 0] }
                  ]
                }
              ]
            ]
          },
          layout: {
            fillColor: () => style.bg,
            hLineWidth: () => 0,
            vLineWidth: () => 0,
            paddingTop: () => 7,
            paddingBottom: () => 7,
            paddingLeft: () => 8,
            paddingRight: () => 8
          }
        }
      ]
    };
  }

  private buildOrderRow(order: Pedido): any[] {
    const isCancelled = order.estado === 'cancelado';
    const pmKey: MetodoPago = order.metodoPago || 'por cobrar';
    const pmStyle = this.paymentStyles[pmKey] || this.paymentStyles['por cobrar'];

    const codigo = `#${order.codigoOrden || order.numeroPedido}`;
    const hora = this.formatTime(order.fechaCreacion);
    const destino = order.paraLlevar ? 'Para llevar' : `Mesa ${order.mesa ?? '-'}`;
    const estado = (order.estado || '').replace('_', ' ').toUpperCase();

    const itemsStack: any[] = (order.items || []).map((item) => ({
      text: [
        { text: `${item.cantidad}x ${item.nombre}`, fontSize: 8.5, bold: true, color: isCancelled ? '#9ca3af' : '#374151' },
        ...(item.comentario && item.comentario.trim()
          ? [{ text: ` (${item.comentario.trim()})`, fontSize: 7.5, italics: true, color: '#6b7280' }]
          : []),
        { text: ` — ${this.formatPrice(item.subtotal)}`, fontSize: 8, color: '#6b7280' }
      ],
      margin: [0, 0, 0, 1.5]
    }));

    if (order.observaciones) {
      itemsStack.push({
        text: `Obs: ${order.observaciones}`,
        fontSize: 7.5,
        italics: true,
        color: '#6b7280',
        margin: [0, 2, 0, 0]
      });
    }

    const paymentStack: any[] = [
      {
        text: pmStyle.label,
        fontSize: 8,
        bold: true,
        color: isCancelled ? '#9ca3af' : pmStyle.color
      }
    ];

    if (pmKey === 'mixto') {
      paymentStack.push({
        text: `Ef: ${this.formatPrice(order.pagoEfectivo ?? 0)}\nTr: ${this.formatPrice(order.pagoTransferencia ?? 0)}`,
        fontSize: 7.5,
        bold: true,
        color: isCancelled ? '#9ca3af' : '#0f766e',
        margin: [0, 2, 0, 0]
      });
    }

    return [
      {
        stack: [
          { text: codigo, fontSize: 9, bold: true, color: isCancelled ? '#9ca3af' : '#4E3629' },
          { text: `${hora} • ${destino}`, fontSize: 7.5, color: '#6b7280', margin: [0, 1, 0, 0] },
          { text: estado, fontSize: 7, bold: true, color: isCancelled ? '#dc2626' : '#8C6239', margin: [0, 2, 0, 0] }
        ]
      },
      {
        stack: itemsStack.length > 0 ? itemsStack : [{ text: '-', fontSize: 8, color: '#9ca3af' }]
      },
      {
        stack: paymentStack
      },
      {
        text: this.formatPrice(order.total),
        fontSize: 9.5,
        bold: true,
        alignment: 'right',
        decoration: isCancelled ? 'lineThrough' : undefined,
        color: isCancelled ? '#9ca3af' : '#4E3629'
      }
    ];
  }

  private formatPrice(value: any): string {
    const num = Number(value);
    return isNaN(num) ? '$0' : `$${num.toLocaleString('es-AR')}`;
  }

  private formatTime(dateInput: any): string {
    if (!dateInput) return '-';
    let d: Date;
    if (typeof dateInput.toDate === 'function') {
      d = dateInput.toDate();
    } else if (dateInput instanceof Date) {
      d = dateInput;
    } else if (dateInput.seconds) {
      d = new Date(dateInput.seconds * 1000);
    } else {
      d = new Date(dateInput);
    }
    return d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
  }
}
