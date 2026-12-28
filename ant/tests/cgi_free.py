"""Reads a multipart form with nothing but the standard library."""
import email.parser
import email.policy


def read(content_type, body):
    message = email.parser.BytesParser(policy=email.policy.HTTP).parsebytes(b"Content-Type: " + content_type.encode() + b"\r\n\r\n" + body)
    fields = {}
    for part in message.iter_parts():
        fields[part.get_param("name", header="content-disposition")] = (part.get_filename(), part.get_payload(decode=True))
    return fields
