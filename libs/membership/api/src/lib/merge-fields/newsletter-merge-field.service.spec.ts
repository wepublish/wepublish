import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { NewsletterMergeFieldService } from './newsletter-merge-field.service';

const row = {
  id: 'field-1',
  createdAt: new Date('2026-12-01'),
  modifiedAt: new Date('2026-12-01'),
  tag: 'FNAME',
  label: 'Vorname',
  description: null,
  expression: 'user.firstName',
  fallback: '',
  position: 0,
};

const setup = () => {
  const prisma = {
    newsletterMergeField: {
      findMany: vi.fn(async () => [row]),
      aggregate: vi.fn(async () => ({ _max: { position: 4 } })),
      create: vi.fn(async ({ data }) => ({ ...row, ...data })),
      update: vi.fn(async ({ data }) => ({ ...row, ...data })),
      delete: vi.fn(async () => row),
    },
  };

  return {
    prisma,
    service: new NewsletterMergeFieldService(prisma as unknown as PrismaClient),
  };
};

const input = {
  tag: 'ABO',
  label: 'Abo',
  expression: 'active_abo',
  fallback: 'nein',
};

const notFound = () =>
  new Prisma.PrismaClientKnownRequestError('not found', {
    code: 'P2025',
    clientVersion: 'x',
  });

describe('NewsletterMergeFieldService', () => {
  it('lists the definitions in their order', async () => {
    const { prisma, service } = setup();

    await expect(service.list()).resolves.toEqual([row]);
    expect(prisma.newsletterMergeField.findMany).toHaveBeenCalledWith({
      orderBy: { position: 'asc' },
    });
  });

  it('adds a definition after the last one', async () => {
    const { prisma, service } = setup();

    await service.create(input);

    expect(prisma.newsletterMergeField.create).toHaveBeenCalledWith({
      data: { ...input, description: null, position: 5 },
    });
  });

  it('starts at 0', async () => {
    const { prisma, service } = setup();
    prisma.newsletterMergeField.aggregate.mockResolvedValue({
      _max: { position: null },
    });

    await service.create(input);

    expect(prisma.newsletterMergeField.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ position: 0 }),
    });
  });

  it('trims and upper-cases the tag', async () => {
    const { prisma, service } = setup();

    await service.create({ ...input, tag: ' abo_2 ' });

    expect(prisma.newsletterMergeField.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ tag: 'ABO_2' }),
    });
  });

  it.each([
    [
      '',
      'Der Tag muss mit einem Buchstaben beginnen und darf nur Buchstaben, Ziffern und _ enthalten, höchstens 10 Zeichen',
    ],
    [
      '1ABO',
      'Der Tag muss mit einem Buchstaben beginnen und darf nur Buchstaben, Ziffern und _ enthalten, höchstens 10 Zeichen',
    ],
    [
      'A:B',
      'Der Tag muss mit einem Buchstaben beginnen und darf nur Buchstaben, Ziffern und _ enthalten, höchstens 10 Zeichen',
    ],
    ['LIST:NAME', '«LIST:NAME» ist ein System-Tag'],
    [
      'ABCDEFGHIJK',
      'Der Tag muss mit einem Buchstaben beginnen und darf nur Buchstaben, Ziffern und _ enthalten, höchstens 10 Zeichen',
    ],
    ['EMAIL', '«EMAIL» ist ein System-Tag'],
    ['UNSUB', '«UNSUB» ist ein System-Tag'],
    ['ARCHIVE_PAGE', '«ARCHIVE_PAGE» ist ein System-Tag'],
  ])('refuses the tag %j', async (tag, message) => {
    const { prisma, service } = setup();

    await expect(service.create({ ...input, tag })).rejects.toThrow(
      new BadRequestException(message)
    );
    expect(prisma.newsletterMergeField.create).not.toHaveBeenCalled();
  });

  it('refuses an expression the evaluator does not know', async () => {
    const { service } = setup();

    await expect(
      service.create({ ...input, expression: 'user.vorname' })
    ).rejects.toThrow(
      new BadRequestException('Unbekannter Ausdruck «user.vorname»')
    );
  });

  it('refuses an empty label', async () => {
    const { service } = setup();

    await expect(service.create({ ...input, label: ' ' })).rejects.toThrow(
      new BadRequestException('Die Bezeichnung fehlt')
    );
  });

  it('names a tag that exists already', async () => {
    const { prisma, service } = setup();
    prisma.newsletterMergeField.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('unique', {
        code: 'P2002',
        clientVersion: 'x',
      })
    );

    await expect(service.create(input)).rejects.toThrow(
      new BadRequestException('Den Tag «ABO» gibt es schon')
    );
  });

  it('updates what it is given', async () => {
    const { prisma, service } = setup();

    await service.update('field-1', { label: 'Neu', fallback: 'Leserin' });

    expect(prisma.newsletterMergeField.update).toHaveBeenCalledWith({
      where: { id: 'field-1' },
      data: { label: 'Neu', fallback: 'Leserin' },
    });
  });

  it('checks a changed tag and expression', async () => {
    const { service } = setup();

    await expect(service.update('field-1', { tag: 'UNSUB' })).rejects.toThrow(
      '«UNSUB» ist ein System-Tag'
    );
    await expect(
      service.update('field-1', { expression: 'nope' })
    ).rejects.toThrow('Unbekannter Ausdruck «nope»');
  });

  it('reports an unknown id as not found', async () => {
    const { prisma, service } = setup();
    prisma.newsletterMergeField.update.mockRejectedValue(notFound());
    prisma.newsletterMergeField.delete.mockRejectedValue(notFound());

    await expect(service.update('nope', { label: 'x' })).rejects.toThrow(
      NotFoundException
    );
    await expect(service.delete('nope')).rejects.toThrow(NotFoundException);
  });

  it('deletes', async () => {
    const { prisma, service } = setup();

    await expect(service.delete('field-1')).resolves.toEqual(row);
    expect(prisma.newsletterMergeField.delete).toHaveBeenCalledWith({
      where: { id: 'field-1' },
    });
  });
});
