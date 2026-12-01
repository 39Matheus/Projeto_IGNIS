/** Fila mínima binária estável: O(log n) por inserção/remoção. */
export class MinHeap {
  data = [];
  sequence = 0;
  get size() { return this.data.length; }
  less(a, b) { return a.priority < b.priority || (a.priority === b.priority && a.order < b.order); }
  push(value, priority) {
    if (!Number.isFinite(priority) || priority < 0) throw new Error('Prioridade inválida');
    const item = { ...value, priority, order: this.sequence++ };
    this.data.push(item);
    let i = this.data.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(item, this.data[p])) break;
      this.data[i] = this.data[p]; i = p;
    }
    this.data[i] = item;
  }
  pop() {
    const root = this.data[0], last = this.data.pop();
    if (this.data.length) {
      let i = 0;
      while (i * 2 + 1 < this.data.length) {
        let child = i * 2 + 1;
        if (child + 1 < this.data.length && this.less(this.data[child + 1], this.data[child])) child++;
        if (!this.less(this.data[child], last)) break;
        this.data[i] = this.data[child]; i = child;
      }
      this.data[i] = last;
    }
    return root;
  }
}
