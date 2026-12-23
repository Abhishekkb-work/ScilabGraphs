function b = sw_messagebox(msg, varargin)
    // Shows the text in the console, because message windows cannot appear here.
    mprintf("[message] %s\n", strcat(msg(:)', " "));
    b = 1;
endfunction
