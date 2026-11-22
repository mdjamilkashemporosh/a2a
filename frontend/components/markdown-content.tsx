import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface MarkdownContentProps {
  content: string;
  streaming?: boolean;
}

export function MarkdownContent({
  content,
  streaming = false,
}: MarkdownContentProps) {
  return (
    <div className={`markdown${streaming ? " is-streaming" : ""}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ node, ...props }) => {
            void node;
            return <a {...props} target="_blank" rel="noreferrer noopener" />;
          },
          table: ({ node, ...props }) => {
            void node;
            return (
              <div className="table-wrap">
                <table {...props} />
              </div>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
