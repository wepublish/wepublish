import styled from '@emotion/styled';
import {
  ChangeEvent,
  DragEvent,
  ReactElement,
  ReactNode,
  useRef,
  useState,
} from 'react';

const Input = styled.input`
  position: absolute;
  top: 0;
  left: 0;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
`;

const FileDropInputWrapper = styled.div<{
  dragging: boolean;
  disabled: boolean;
}>`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding-top: 20px;
  padding-bottom: 20px;
  padding-left: 20px;
  padding-right: 20px;
  border-radius: ${({ theme }) => theme.shape.borderRadius + 'px'};
  border-style: dashed;
  border-width: 1px;
  position: relative;
  font-size: ${({ theme }) => theme.typography.body2.fontSize};
  text-align: center;
  transition: ${({ theme }) =>
    theme.transitions.create(['border-color', 'background-color', 'color'])};
  border-color: ${({ dragging, theme }) =>
    dragging ?
      theme.vars.palette.primary.main
    : theme.vars.palette.action.disabled};
  background-color: ${({ dragging, theme }) =>
    dragging ?
      `rgba(${theme.vars.palette.primary.mainChannel} / 0.08)`
    : theme.vars.palette.background.default};
  color: ${({ dragging, theme }) =>
    dragging ?
      theme.vars.palette.primary.main
    : theme.vars.palette.text.secondary};
  fill: currentColor;
  cursor: ${({ disabled }) => (disabled ? 'not-allowed' : 'pointer')};

  &:hover {
    border-color: ${({ theme }) => theme.vars.palette.text.primary};
    color: ${({ theme }) => theme.vars.palette.text.primary};
  }

  &:has(input:focus-visible) {
    outline: 2px solid ${({ theme }) => theme.vars.palette.primary.main};
    outline-offset: 2px;
    border-color: ${({ theme }) => theme.vars.palette.primary.main};
    color: ${({ theme }) => theme.vars.palette.text.primary};
  }
`;

export interface FileDropInputProps {
  disabled?: boolean;
  accept?: string;
  multiple?: boolean;

  icon?: ReactElement;
  text?: string;
  label?: string;
  children?: ReactNode;
  'aria-describedby'?: string;

  onDrop: (fileList: File[]) => void;
}

export function FileDropInput({
  disabled = false,
  accept,
  multiple,
  onDrop,
  icon,
  text,
  label,
  children,
  'aria-describedby': ariaDescribedby,
}: FileDropInputProps) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  function handleDragIn(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();

    setDragging(true);
  }

  function handleDragOut(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();

    setDragging(false);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();

    setDragging(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onDrop(Array.from(e.dataTransfer.files));
      e.dataTransfer.clearData();
    }
  }

  const inputName = label ?? (children ? undefined : text);

  function handleInputChange(e: ChangeEvent<HTMLInputElement>) {
    if (e.target.files) {
      onDrop(Array.from(e.target.files));
    }
  }

  return (
    <FileDropInputWrapper
      dragging={dragging}
      disabled={disabled}
      onDrop={!disabled ? handleDrop : undefined}
      onDragOver={!disabled ? handleDragIn : undefined}
      onDragLeave={!disabled ? handleDragOut : undefined}
      onClick={() => inputRef.current!.click()}
    >
      {children ?? (
        <>
          {icon && icon}
          <div>{text}</div>
        </>
      )}
      <Input
        ref={inputRef}
        type="file"
        value={''}
        accept={accept}
        multiple={multiple}
        aria-label={text}
        onChange={handleInputChange}
        disabled={disabled}
        aria-label={inputName}
        aria-describedby={ariaDescribedby}
        tabIndex={inputName ? undefined : -1}
        aria-hidden={inputName ? undefined : true}
        onClick={event => event.stopPropagation()}
      />
    </FileDropInputWrapper>
  );
}
