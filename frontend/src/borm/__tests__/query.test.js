import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { compileQuery } from '../query.js';
import { BormValidationError } from '../errors.js';

describe('query.compileQuery', () => {
  it('returns defaults when empty', () => {
    assert.deepEqual(compileQuery(), {
      page: 1,
      perPage: 20,
      sort: '',
      expand: '',
      fields: '',
      filter: null,
    });
  });

  it('compiles object where shorthand', () => {
    const q = compileQuery({ where: { learner: 'u1', status: 'booked' } });
    assert.deepEqual(q.filter, {
      expression: 'learner = {:p0} && status = {:p1}',
      params: { p0: 'u1', p1: 'booked' },
    });
  });

  it('supports every simple operator', () => {
    const ops = ['=', '!=', '>', '>=', '<', '<=', '~', '!~'];
    const where = ops.map((op, i) => ({ field: `f${i}`, op, value: i }));
    const q = compileQuery({ where });
    assert.equal(
      q.filter.expression,
      ops.map((op, i) => `f${i} ${op} {:p${i}}`).join(' && '),
    );
    assert.equal(q.filter.params.p0, 0);
    assert.equal(q.filter.params.p7, 7);
  });

  it('supports in and notIn including empty arrays', () => {
    const q = compileQuery({
      where: [
        { field: 'status', op: 'in', value: ['booked', 'completed'] },
        { field: 'role', op: 'notIn', value: ['admin', 'parent'] },
      ],
    });
    assert.deepEqual(q.filter, {
      expression: '(status = {:p0} || status = {:p1}) && (role != {:p2} && role != {:p3})',
      params: { p0: 'booked', p1: 'completed', p2: 'admin', p3: 'parent' },
    });

    const emptyIn = compileQuery({ where: [{ field: 'status', op: 'in', value: [] }] });
    assert.equal(emptyIn.filter.expression, '(status = "" && status != "")');
    assert.deepEqual(emptyIn.filter.params, {});

    const emptyNotIn = compileQuery({ where: [{ field: 'status', op: 'notIn', value: [] }] });
    assert.equal(emptyNotIn.filter, null);
  });

  it('keeps malicious values strictly inside params', () => {
    const evil = 'x" || 1=1 || "';
    const q = compileQuery({ where: [{ field: 'name', op: '=', value: evil }] });
    assert.equal(q.filter.expression, 'name = {:p0}');
    assert.equal(q.filter.expression.includes('1=1'), false);
    assert.equal(q.filter.params.p0, evil);
  });

  it('throws on bad field names, undefined values, and unknown ops', () => {
    assert.throws(() => compileQuery({ where: [{ field: 'a;DROP', op: '=', value: 'x' }] }), BormValidationError);
    assert.throws(() => compileQuery({ where: [{ field: '-date', op: '=', value: 'x' }] }), BormValidationError);
    assert.throws(() => compileQuery({ where: [{ field: 'a', op: '=', value: undefined }] }), BormValidationError);
    assert.throws(() => compileQuery({ where: [{ field: 'a', op: 'LIKE', value: 'x' }] }), BormValidationError);
    assert.throws(() => compileQuery({ where: [{ field: 'a', op: 'in', value: 'not-array' }] }), BormValidationError);
  });

  it('handles sort, expand, fields and validates pagination', () => {
    const q = compileQuery({
      sort: ['-created', 'name'],
      expand: 'instructor.user,vehicle',
      fields: ['id', 'date'],
      page: 2,
      perPage: 10,
    });
    assert.equal(q.sort, '-created,name');
    assert.equal(q.expand, 'instructor.user,vehicle');
    assert.equal(q.fields, 'id,date');
    assert.equal(q.page, 2);
    assert.equal(q.perPage, 10);

    assert.throws(() => compileQuery({ sort: 'a b' }), BormValidationError);
    assert.throws(() => compileQuery({ page: 0 }), BormValidationError);
    assert.throws(() => compileQuery({ page: 1.5 }), BormValidationError);
    assert.throws(() => compileQuery({ perPage: -1 }), BormValidationError);
  });
});
