import { createTheme, ThemeProvider } from '@mui/material';
import { fireEvent, render, screen } from '@testing-library/react';
import { ReactNode } from 'react';

import { FileDropInput } from './fileDropInput';

const theme = createTheme({ cssVariables: true });

const renderInput = (ui: ReactNode) =>
  render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>);

describe('FileDropInput', () => {
  it('names the file input after the visible drop text', () => {
    renderInput(
      <FileDropInput
        text="Drop file here or click to select"
        onDrop={vi.fn()}
      />
    );

    const input = screen.getByLabelText('Drop file here or click to select');

    expect(input).toHaveAttribute('type', 'file');
    expect(input).not.toHaveAttribute('tabindex', '-1');
  });

  it('describes the file input with a hint rendered elsewhere', () => {
    renderInput(
      <>
        <FileDropInput
          text="Drop file"
          aria-describedby="size-hint"
          onDrop={vi.fn()}
        />
        <span id="size-hint">Maximum file size 10 MB</span>
      </>
    );

    expect(screen.getByLabelText('Drop file')).toHaveAccessibleDescription(
      'Maximum file size 10 MB'
    );
  });

  it('hides the file input visually without shrinking it to nothing', () => {
    renderInput(
      <FileDropInput
        text="Drop file"
        onDrop={vi.fn()}
      />
    );

    const input = screen.getByLabelText('Drop file');

    expect(input).toHaveStyle({ width: '1px', height: '1px' });
  });

  it('takes the input out of the tab order when the content brings its own button', () => {
    const { container } = renderInput(
      <FileDropInput onDrop={vi.fn()}>
        <button type="button">Choose file</button>
      </FileDropInput>
    );

    expect(container.querySelector('input[type="file"]')).toHaveAttribute(
      'tabindex',
      '-1'
    );
  });

  it('still opens the file dialog from a button in its content', () => {
    const { container } = renderInput(
      <FileDropInput onDrop={vi.fn()}>
        <button type="button">Choose file</button>
      </FileDropInput>
    );

    const input = container.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    const click = vi.spyOn(input, 'click');

    fireEvent.click(screen.getByRole('button', { name: 'Choose file' }));

    expect(click).toHaveBeenCalled();
  });

  it('can be named separately from its content', () => {
    renderInput(
      <FileDropInput
        label="Upload image"
        onDrop={vi.fn()}
      >
        <span>Drop here</span>
      </FileDropInput>
    );

    expect(screen.getByLabelText('Upload image')).not.toHaveAttribute(
      'tabindex',
      '-1'
    );
  });

  describe('choosing files', () => {
    const photo = new File(['a'], 'a.jpg', { type: 'image/jpeg' });
    const scan = new File(['b'], 'b.png', { type: 'image/png' });

    const renderDrop = (props: { multiple?: boolean } = {}) => {
      const onDrop = vi.fn();

      renderInput(
        <FileDropInput
          text="Drop images"
          onDrop={onDrop}
          {...props}
        />
      );

      return onDrop;
    };

    it('lets the file chooser pick one file by default', () => {
      renderDrop();

      expect(screen.getByLabelText('Drop images')).not.toHaveAttribute(
        'multiple'
      );
    });

    it('lets the file chooser pick several files when multiple', () => {
      renderDrop({ multiple: true });

      expect(screen.getByLabelText('Drop images')).toHaveAttribute('multiple');
    });

    it('passes every chosen file on', () => {
      const onDrop = renderDrop({ multiple: true });

      fireEvent.change(screen.getByLabelText('Drop images'), {
        target: { files: [photo, scan] },
      });

      expect(onDrop).toHaveBeenCalledWith([photo, scan]);
    });

    it('passes every dropped file on', () => {
      const onDrop = renderDrop({ multiple: true });

      fireEvent.drop(screen.getByText('Drop images'), {
        dataTransfer: { files: [photo, scan], clearData: vi.fn() },
      });

      expect(onDrop).toHaveBeenCalledWith([photo, scan]);
    });
  });
});
